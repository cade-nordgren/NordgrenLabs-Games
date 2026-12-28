# Summit online: server contract

The HTTP API of Summit's online rooms, for the browser client (`site/summit/index.html`, through Bomb's `site/bomb/ui/net.js` with `base: '/api/summit/rooms'`). The server is `server/rooms.js` with the Summit adapter in `server/summit.js`; the rules are `site/summit/engine.js`; the tables are Bomb's (`migrations/0002_rooms.sql`, no new migration). Tested in `server/summit.test.js` and `tests/summit/engine.test.js`. One player acts at a time, on their own phone, and everyone watches the climb.

Everything in `bomb-online-contract.md` under **Basics**, **Errors common to every route**, `name`, `code` and `actionId` applies unchanged, with `/api/summit/rooms` in place of `/api/bomb/rooms`. A room's stored state carries `kind: 'summit'`, so a Summit code or id never opens another game's room (404), as in `crossix-online-contract.md`. The differences are below.

## Routes

| Route | Body | Answer |
|---|---|---|
| `POST /api/summit/rooms` | `{ name }` | `{ id, version, view }`: a lobby with you in seat 0, the host |
| `POST /api/summit/rooms/join` | `{ code, name }` | `{ id, version, view }`; 404 no such room; 409 `full` (4 seated) or `started`; already seated: the room as it is |
| `GET /api/summit/rooms/:id?since=v` | | long poll, held up to 20 s; at timeout it also sends `{ version, view }`, so `connected` stays current |
| `POST /api/summit/rooms/:id/actions` | `{ action, expect, actionId }` | `{ version, view }`; `LEAVE` answers `{ version, view: null }` |

## The view

```js
{
  room: { id, code, phase: 'lobby' | 'game' | 'over', host: 0, rematch: [seat...], startedAt: null, endedAt: ms | null,
          seats: [{ name, connected }] },   // connected: polled in the last 60 s
  game: null
    | { rollOff: { names, rounds: [[die | null per seat]...], cur: [die | null per seat] } }   // who goes first, as in Crossix
    | { v: 1, names, first, firstRolls,                  // firstRolls: the roll for first, to show it
        prog: [[steps per column 2..12] per seat], claimed: [seat | -1 per column], run: [step | null per column],
        dice: [a, b, c, d] | null, phase: 'roll' | 'choose' | 'over', turn, n, turns, winner: seat | -1,
        last: null | { k: 'stop' | 'bust' | 'skip', p, ... } },
  you: 0..3
}
```

Nothing is secret: the server rolls the four dice with `crypto.getRandomValues` at the moment of a roll, so there is no seed. `n` counts every roll of the game; `choose` and `stop` name the roll they are for.

## Who goes first

`START` and every rematch open with the roll-off from `crossix-online-contract.md`: each seat taps Roll for its own die (`firstRoll`), the highest die starts, ties roll again among the tied. The game that results has `first` and `turn` set to the winner and `firstRolls` holding the rounds.

## Actions

| Action | Who, when | Expect | Refusals (409) |
|---|---|---|---|
| `{ type: 'START' }` | host, lobby, 2 or more seated | any | `started`, `not_host`, `too_few_players` |
| `{ type: 'firstRoll' }` | a seat still rolling for first with no die this round | any | `illegal`; every game action before it is decided: `not_started` |
| `{ type: 'roll' }` | the active seat, `roll` phase; the server rolls four dice. A roll with no climb busts: the run is lost and the turn passes in the same write | strict | `stale`, `not_your_turn`, `illegal` (choose first, or the game is over) |
| `{ type: 'choose', n, cols }` | the active seat, `choose` phase; `n` must be `game.n`; `cols` is 1 or 2 column indexes 0..10 that are one of `options(game, game.dice)` | strict | `stale` (another `n`, or an old version), `not_your_turn`, `illegal` (not an option, or nothing to choose) |
| `{ type: 'stop', n }` | the active seat, `roll` phase with at least one climber out; banks the run, claims finished columns, passes the turn (or wins) | strict | `stale`, `not_your_turn`, `illegal` (nothing to bank, or `choose` first) |
| `{ type: 'skip', seat }` | any other seat, for the active seat when it has not polled for 60 s; its turn ends with nothing banked. During the roll-off it rolls that seat's die instead, as in Crossix and Bank | strict | `stale`, `not_away`, `illegal` (yourself, a seat that is not the active one, or the game is over) |
| `{ type: 'REMATCH' }` | over; the new roll-off starts when every seat has voted | any | `not_over` |
| `{ type: 'LEAVE' }` | lobby or over | any | `started` |

- A malformed action (unknown `type`, `cols` not 1 or 2 integers 0..10, a missing or non-integer `n`, `seat` outside 0..3) is a 400 `invalid` / `action`. Fields not listed are dropped.
- Only the active seat may roll, choose or stop (`not_your_turn` for anyone else, checked before `n`). The roll, choose and stop are checked strictly against `expect`; only `firstRoll` (and the room-level `START`, `REMATCH`, `LEAVE`) is taken at any version.
- The game ends in the write of the winning `stop`: `phase` is `over`, `winner` is the seat, and `room.endedAt` is set.
- There is no timer and no kicking: `skip` is the only way past a phone that has gone quiet.
- Per turn, a player makes about 2 to 4 requests per roll (the roll and its choice), each waking up to 3 other polls: well inside the free plan's daily limits for a 4-player game.
