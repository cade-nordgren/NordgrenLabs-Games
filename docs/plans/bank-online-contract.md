# Bank online: server contract

The HTTP API of Bank's online rooms, for the browser client (`site/bank/index.html`, through Bomb's `site/bomb/ui/net.js` with `base: '/api/bank/rooms'`). The server is `server/rooms.js` with the Bank adapter in `server/bank.js`; the rules are `site/bank/engine.js`; the tables are Bomb's (`migrations/0002_rooms.sql`, no new migration). Tested in `server/bank.test.js` and `tests/bank/engine.test.js`. Built 2026-12-20 on the owner's request: a room code like Crossix, the roller taps Roll on their own turn, everyone sees the dice, and everyone must pass or bank before the next player can roll. The same day the owner dropped the question on the first two rolls of a round.

Everything in `bomb-online-contract.md` under **Basics**, **Errors common to every route**, `name`, `code` and `actionId` applies unchanged, with `/api/bank/rooms` in place of `/api/bomb/rooms`. A room's stored state carries `kind: 'bank'`, so a Bank code or id never opens another game's room (404), as in `crossix-online-contract.md`. The differences are below.

## Routes

| Route | Body | Answer |
|---|---|---|
| `POST /api/bank/rooms` | `{ name, rounds }` (`rounds` 1 to 99, fixed for the room) | `{ id, version, view }`: a lobby with you in seat 0, the host |
| `POST /api/bank/rooms/join` | `{ code, name }` | `{ id, version, view }`; 404 no such room; 409 `full` (12 seated) or `started`; already seated: the room as it is |
| `GET /api/bank/rooms/:id?since=v` | | long poll, held up to 20 s; at timeout it also sends `{ version, view }`, so `connected` stays current |
| `POST /api/bank/rooms/:id/actions` | `{ action, expect, actionId }` | `{ version, view }`; `LEAVE` answers `{ version, view: null }` |

## The view

```js
{
  room: { id, code, phase: 'lobby' | 'game' | 'over', host: 0, rounds, hide: 0 | 3 | 5, canUndo, rematch: [seat...], startedAt: null, endedAt: ms | null,
          seats: [{ name, connected }] },   // connected: polled in the last 60 s
  game: null
    | { rollOff: { names, rounds: [[die | null per seat]...], cur: [die | null per seat] } }   // who goes first, as in Crossix
    | { v: 1, names, rounds, first, firstRolls, hide,    // firstRolls: the roll for first, to show it; hide: see below
        round, pot, rolls, n,                            // rolls: this round's; n: every roll of the game
        turn, phase: 'roll' | 'decide' | 'over', dice: [a, b] | null, bust, msg,
        scores: [...], banked: [null | amount...], decided: [bool...],
        stats: { rolls, lucky: [...], bad: [...], boos: [...], lost: [...] } },
  you: 0..11
}
```

Nothing is secret but an answer the host has hidden (`hide` below): the server rolls each pair of dice when the roller taps (`crypto.getRandomValues`), so there is no seed. The roller is `roller(game)` from the engine: the next seat from `turn` that has not banked this round.

## Actions

| Action | Who, when | Expect | Refusals (409) |
|---|---|---|---|
| `{ type: 'START' }` | host, lobby, 2 or more seated; opens with the roll for who goes first | any | `started`, `not_host`, `too_few_players` |
| `{ type: 'firstRoll' }` | a seat still rolling for first with no die this round | any | `illegal`; every game action before it is decided: `not_started` |
| `{ type: 'roll' }` | the roller, `roll` phase | strict | `stale`, `not_your_turn`, `illegal` |
| `{ type: 'decide', n, bank }` | a seat still in the round that has not answered roll `n`; or the last seat in, banking between its own rolls | any | `stale` (another roll), `illegal` (already answered or banked, or nothing to answer) |
| `{ type: 'undo' }` | the host, while `room.canUndo` | strict | `stale`, `not_host`, `illegal` (nothing since the last roll) |
| `{ type: 'boo' }` | any seat, once, while `game.bust` and the game is not over | any | `illegal` (no seven to boo, already booed, or the game is over) |
| `{ type: 'hide', last }` | the host, any time from the lobby on; `last` is 0 (off), 3 or 5 | any | `not_host` |
| `{ type: 'skip', seat }` | anyone, for another seat not seen for 60 s | strict | `stale`, `not_away`, `illegal` |
| `{ type: 'REMATCH' }` | over; the new game starts when every seat has voted | any | `not_over` |
| `{ type: 'LEAVE' }` | lobby or over | any | `started` |

- The first two rolls of a round stay in `roll` and go straight to the next roller: the next roll is safe too, so there is nothing to choose. From the third roll, a roll that does not end the round moves to `decide`: every seat still in answers `bank: false` (pass) or `bank: true` (the bank is added to their score and they sit out the round). The last answer moves back to `roll`. Seats that banked on an earlier roll have nothing to answer.
- A seven after the third roll, or the last seat banking, ends the round, and the next round starts in the same write (`msg` says how it ended; `bust` is true after a seven until the next roll). After the last round `phase` is `over`.
- `decide` carries the roll number `n` instead of relying on `expect`, so simultaneous answers all apply and a late one never lands on the next roll.
- `skip` rolls for the roller in the `roll` phase and continues (passes) for a seat in the `decide` phase. There is no timer and no kicking.
- The last seat in is never asked (owner, 2026-12-20): once one seat is left the phase is `roll` whether or not it has answered, its own rolls go back to `roll`, and from the third roll on it may send `decide` with `bank: true` in the `roll` phase. The screens call `bank: false` Continue.
- `stats` (owner, 2026-12-24), for the final screen: `rolls` counts every roll; per seat, `lucky` is sevens on a safe roll, `bad` is sevens that ended a round, `boos` is boos received by whoever rolled the seven, and `lost` is the points left in the bank when a seven hit, for each seat still in. A game stored before stats has none until its next roll, and counts from there.
- `hide` (owner, 2026-12-25): the host hides Continue and Bank in the last 3 or 5 rounds. The setting is the room's (`room.hide`, kept for rematches) and is copied into the game (`game.hide`). In those rounds, while the phase is `decide`, the view each seat gets (`viewFor` in the engine) shows every other seat's bank made on this roll as not made: `banked` null and the points not yet in `scores`, with `decided` true. The last answer leaves `decide`, so every view then shows them together. Earlier banks of the round, and a seat's own, always show. The stored game is never changed by this. A game stored before it has no `hide` and is still valid.
- `boo` (owner, 2026-12-21): after a seven ends a round, `game.boos` lists the seats that booed, first to last; each seat may boo once, and the next roll empties the list. A boo is never put on the undo stack. A game stored before boos existed has no `boos` and is still valid.
- `undo` (owner, 2026-12-20) puts back the game as it was before the last answer, one answer at a time, back to the last roll and never over it (a roll empties the stack, so dice are never rolled again). It can bring back a round, or the game, that the last bank ended. The stack is `undo` in the room's stored state, never in a view; `room.canUndo` says whether there is anything on it.

## Requests

Per roll with N players still in: 1 roll and up to N answers, each waking N polls, about (N + 1)² requests. A 15-round game for 6 players is roughly 4,000 to 5,000 Worker requests and a few hundred D1 writes, against 100,000 a day of each on the free plan.
