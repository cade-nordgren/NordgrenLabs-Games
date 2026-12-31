# Crossix II: engine and online contract

Crossix II is Crossix with a choice of board. It plays as Crossix (`site/crossix/engine`): the same actions, phases,
physical and digital modes, roll for who goes first, and the same dice for the same seed. Crossix's own sheet (Classic)
is not on the list: Crossix covers it (the owner's ruling, 2026-12-30). The boards are data in
`site/crossix2/engine/boards.js`; their rules start from the owner's prototype
(`C:\Users\cades\Projects\artifacts\crossix-boards\index.html` and `RULINGS.md`), with the numbers of Bonus squares, Fifth
lane and Risky lane retuned by overnight simulations (game length and blowouts near Classic's). This file is what a
page is built against.

```
site/crossix2/engine/boards.js   board data and schema, checkBoard, the small lane rules, emptySheet, score, standings
site/crossix2/engine/moves.js    canMark, isSkipped, applyPicks, pickOptions, pickedCells, cellChoice, freeTargets,
                                 bonusTargets, sheetView (everything a page needs to draw a sheet)
site/crossix2/engine/reducer.js  newGame, reduce, resolve, rollers/rollWinner/rollOff, endReason, closedLanes, validState
site/crossix2/engine/history.js  record, undo, cleanHist (Crossix's, unchanged)
tests/crossix2/engine.test.js    node --test "tests/crossix2/*.test.js"
server/crossix2.js               the rooms adapter (kind 'crossix2', /api/crossix2/rooms)
server/crossix2.test.js          the adapter through the Worker (cd server && npm test)
```

## Board schema

A board is a frozen object. Defaults fill in everything a board does not list (see `LANE` and `RULES` in boards.js), and
`checkBoard` throws at load when a board cannot be played, so a bad edit fails every test at once. Changing any number
below is a data change: no engine change is needed.

```js
{
  id: 'risky', name: 'Risky lane', blurb: 'Blue scores only if you reach six crosses.',
  shuffle: false,       // true: every game shuffles the lanes; 'stars': every game places the stars anew (see Shuffled boards below)
  marksBeforeLast: 5,   // crosses a lane needs before its lock may be taken
  maxPenalties: 4,      // the game ends when a player has this many
  penalty: 5,           // points off for each
  locksToEnd: 2,        // closed lanes that end the game
  sets: null,           // or { points }: a number crossed in every lane with a die is a set, worth points at the end
  bonus: {              // free crosses (only used by lanes with stars)
    target: 'next',     // 'next': the cell just right of the newest cross in an ordered lane (the first cell of an
                        //   empty one), never an any-order lane; 'any': any cell that lane would take now
    sameLane: false,    // may it go in the lane of the star that earned it
    lock: false,        // may it be a lane's lock (it still needs marksBeforeLast crosses there)
    chain: false,       // does a free cross on a star earn another
  },
  lanes: [{
    id: 'red', name: 'Red',  // id doubles as the colour key (red, yellow, green, blue, purple)
    nums: [2, ..., 12],      // 2 to 11 cells in sheet order left to right; a cell is a number 2 to 12, or an array of
                             //   them (a shared box, crossed by any one of its numbers, once); each number once a lane
    die: true,               // has a colour die (false: the white sum only)
    lock: true,              // the last cell is the lock (crossing it closes the lane for everyone)
    anyOrder: false,         // cells crossed in any order, nothing skipped (never with a lock)
    stars: [],               // cell indices that earn a free cross (never the lock)
    risky: null,             // or { min, mult, fail }: with at least min crosses the lane scores mult x its points,
                             //   with fewer fail x its points (fail 0: nothing; fail -1 would make it a loss)
  }],
}
```

`checkBoard` rules: 1 to 6 lanes (`MAX_LANES`); the numbers above as integers in range; `target` 'next' or 'any'; the
three bonus flags boolean; `shuffle` true, false or 'stars' if given; when any lane can lock, at least `locksToEnd` lanes can; per
lane 2 to 11 cells, each a number 2 to 12 or an array of two or more, no number twice in a lane, no lock on an any-order lane, stars on real cells and never the lock, `risky` with integer `min` 1 to 12 and
numeric `mult` and `fail`; `sets` null or `{ points }` (1 to 100), and only when every lane with a die holds the same
numbers, one number a cell (`setsOf` and `setsView` read cells as numbers).

The boards (`BOARDS`, in menu order; `boardOf(id)` gives one or null). "Crossix's lanes" is red and yellow 2 to 12,
green and blue 12 to 2:

| id | name | what differs from Crossix |
|---|---|---|
| `scrambled` | Scrambled | `shuffle: true`: every game shuffles each lane into a random order of 2 to 12 (owner's rulings: random for every game, and each lane's last number, its lock, a 2 or a 12, two lanes of each); the last cell is always the lock, whatever its number. Its listed lanes are Crossix's lanes, only for their shape |
| `switchback` | Switchback | red and yellow 2 11 3 10 4 9 5 8 6 7 12; green and blue 12 3 11 4 10 5 9 6 8 7 2 (owner's ruling for red and yellow; green and blue are its mirror, as the owner's typed list repeated 4 and 5) |
| `bonus` | Bonus squares | `shuffle: 'stars'`: two stars a lane, placed anew for every game on any cell but a 2, a 12 or the lock (owner's ruling, 2026-12-31); the listed stars, cells 2 and 3, only say how many, and are what a game saved before that ruling (no `code`) still plays on; `marksBeforeLast: 6`; `bonus.chain: true` (same ruling), the rest of `bonus` as the defaults above |
| `fifth` | Fifth lane | a fifth lane `purple`, nums 2 to 12, `die: false, lock: false, anyOrder: true` |
| `risky` | Risky lane | blue `risky: { min: 6, mult: 1, fail: 0 }`: its usual points with 6 or more crosses, nothing with fewer |
| `sets` | Sets | Crossix's lanes and `sets: { points: 8 }`: a number crossed in all four colours scores 8 at the end (a lock counts once crossed, so 2 and 12 can be sets, though rarely) |
| `sprint` | Sprint | seven boxes a lane, some shared: red and yellow `[[2, 3], [4, 5], 6, 7, 8, [9, 10], [11, 12]]`, green and blue `[[12, 11], [10, 9], 8, 7, 6, [5, 4], [3, 2]]`; the last box is the lock; the default lock rule (five crosses before a lock, two locks end the game), chosen by simulation. The page prints a shared box as "2-3" |

### Shuffled boards

A board with `shuffle: true` gets new lanes every game. The game carries a board code, `g.code`: five characters from
`CODE_CHARS` (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, no look-alikes). The lanes are a pure function of the code: FNV-1a of the
code seeds a mulberry32 stream, and each lane's numbers go through a Fisher-Yates shuffle (`shuffleLane` in boards.js,
the one place to add a constraint, such as which numbers may be a lock). `boardFor(g)` returns the board a game is played
on: for a shuffled board, the board with those lanes and `code` (frozen, cached by code); for any other,
`boardOf(g.board)`. Every engine function that takes the game uses it, and so does the page, so every phone with the same
code has the same sheet. A board with `shuffle` and no `code` is the board before a game: the page says the lanes are
shuffled for every game instead of listing numbers.

A board with `shuffle: 'stars'` keeps its lanes and gets new stars every game, from the same code and stream: each
lane keeps its number of stars, on cells drawn at random from those that hold neither a 2 nor a 12 and are not the lock
(`shuffleStars` in boards.js). Everything above about the code holds. One exception: a game on such a board with no
`code` is valid and plays on the listed stars (a save or a room from before the stars moved). `isCode(c)`, `readCode(text)` (a typed code: spaces dropped, lower
case allowed; null when not a code) and `codeFrom(n)` (a code from any 32-bit number) are exported.

Other exports: `MAX_PLAYERS` 5 (one device), `MAX_ONLINE` 8, `MAX_LANES` 6, `POINTS` (0 to 12 crosses), `points(n)` and
`triangular(n)` (n(n+1)/2, for any count), and the lane rules every check goes through: `lastIndex(ln)`,
`isLockCell(ln, i)`, `laneCloses(ln)` (only a lane with a lock closes), `takesColour(ln)`, `isStar(ln, i)`;
`cellHas(cell, n)` (a cell holds n, shared boxes too); `lockReady(b, sheet, l)` is in moves.js; `setsOf(b, sheet)` gives the numbers a sheet has as sets (used by `score`).

## State

Plain JSON, the Crossix state plus `board` (and `code` on a shuffled board), and two fields per sheet:

```
{ v: 1, board: 'scrambled' | 'switchback' | 'bonus' | 'fifth' | 'risky' | 'sets' | 'sprint', mode: 'physical' | 'digital', seed, rng,
  code?,                                          // the board code, when the board has shuffle (always for true; for 'stars' unless saved before 2026-12-31)
  first, rolls?,                                  // who goes first, as Crossix (rolls missing: no roll was made)
  status: 'playing' | 'over',
  players: [{ name, marks: [[i...] per lane], locks: [bool per lane], penalties,
              bonus: [lane...],                   // free crosses earned and not yet taken: the star's lane, oldest first
              free: [[i...] per lane] }],         // which marks were free crosses
  closed: [bool per lane],
  turn: null                                      // physical
      | { n, active, phase: 'roll' | 'choose' | 'bonus' | 'over',
          dice: null | { w: [a, b], c: [die | null per lane] },   // null for a lane without a die or closed before the roll
          picks: [{ white: lane | null, colour: { lane, die } | null, penalty }] (choose only, else []),
          done: [bool per player] (choose only, else []) } }
```

Marks in an ordered lane are strictly increasing cell indices, so the newest is the last; in an any-order lane they are
unique, in the order crossed. Every per-lane array has one entry per board lane (five on `fifth`).

`newGame({ board = BOARDS[0].id, mode, names, seed, first = 0, rolls = [], code })` throws for an unknown board (a page
or the server only ever passes a board id from `BOARDS`) or a `code` that is not one. On a shuffled board, `code` is
the board code to play (a typed one, so several phones share a sheet); without it the code comes from the seed through
a stream of its own, so `g.rng` and the dice are the same whatever the code. The board and its code are fixed for the
game: no action changes `g.board` or `g.code`.

## Actions (`reduce(g, action)`)

`reduce` returns a new state, or **the same object** when the action is not legal now (that is how a page tells). Once
`status` is 'over' nothing applies. `player` is a seat index, `lane` a lane index, `index` a cell index.

| Action | Mode | Legal when |
|---|---|---|
| `{ type: 'mark', player, lane, index }` | physical | `canMark` (below). A star crossed queues a free cross; a lock closes the lane at once |
| `{ type: 'penalty', player, add }` | physical | add: under `maxPenalties`; `add: false` takes one back (above 0) |
| `{ type: 'close', lane }` | physical | toggles a lane closed by someone off this device; only a lane with a lock, and only while nobody here holds its lock |
| `{ type: 'bonus', player, lane, index }` | both | the player has a free cross waiting and `{ lane, index }` is one of `bonusTargets(g, player)`; digital: only in the bonus phase |
| `{ type: 'roll' }` | digital | phase roll; rolls two whites, then a die for each lane with a die that is not closed, in lane order |
| `{ type: 'choose', player, lane, index }` | digital | a tap on a cell while choosing: `cellChoice` is not 'none' (adds, moves, swaps or takes back a pick) |
| `{ type: 'pick', player, kind: 'white', lane }` | digital | choose phase, not done; the whole pick stays legal |
| `{ type: 'pick', player, kind: 'colour', lane, die: 0 \| 1 }` | digital | as white, and the player is active and the lane has a die |
| `{ type: 'unpick', player, kind }` | digital | choose phase, not done |
| `{ type: 'penalty', player, add }` | digital | the active player, choose phase, not done; ticking clears their picks, a pick unticks it |
| `{ type: 'done', player, value }` | digital | choose phase; `value: false` reopens; the active player needs a pick or a ticked penalty (`canEnd`). The last Done resolves |

`canMark(b, sheet, closed, l, i)`: the lane exists and is not closed; `i` is a cell; any-order lane: not yet crossed;
ordered lane: right of the newest cross, and the lock cell only once `marksBeforeLast` crosses are in the lane.

Picks (digital) are Crossix's: anyone may pick the white sum in one lane; the active player may also pick one white die
plus one colour die in that colour's lane, applied after the white pick, each against the sheet left by the one
before and the lanes closed before the roll. Purple (no die) takes the white sum only.

### Resolve and the bonus phase

When the last player is done, `resolve`: picks become marks, every lane locked on the roll closes, the active
player's ticked penalty counts, and each star crossed by a pick queues a free cross (`sheet.bonus`, the star's lane).
A free cross with nowhere to go is dropped at once (each player's oldest is dropped until it has a target; this
repeats after every mark, free cross and close). If any player still has one waiting, the phase is **'bonus'**,
`picks` and `done` are empty and the dice stay on show; otherwise the end check runs and the next player's roll phase
starts (`n + 1`).

In the bonus phase every player with a free cross waiting takes their oldest with `bonus`, in any order between
players. Targets (`freeTargets(b, closed, sheet, from)`; `bonusTargets(g, p)` for the player's oldest) on the five
boards: every open ordered lane but the star's own, the cell just right of the newest cross there (the first cell when
empty), never a lock, never purple. A free cross is marked and recorded in `sheet.free`; on a star it earns another
when the board has `bonus.chain` (Bonus squares does), from that star's lane, and nothing otherwise. It is not optional: there is no action to decline it. When the last one is taken the end check runs and the
next roll starts, exactly as after a resolve.

The end waits for free crosses: a roll that ends the game (a second lane closed, a fourth penalty) still has its bonus
phase, and the game is over once those are taken.

**Physical mode** (the page cannot see the dice, so the engine cannot know when a roll is over): crossing a star with
`mark` queues the free cross the same way, other marks are not blocked (the rest of that roll still goes on paper), and
the player takes it any time with `bonus`. Targets, dropping and "lost when nowhere to go" are the same. The end waits
for waiting free crosses, as in digital. Suggested page behaviour: show a "free cross" badge on that player's chip and
ring the targets; a tap on a ringed target while one waits sends `bonus` (this is the page's call; the engine takes
either action).

### The end

`endReason(g)`: 'penalties' (a player at `maxPenalties`) or 'locks' (at least `locksToEnd` closed lanes), else null.
`closedLanes(g)` lists every closed lane index. **The results line must use `closedLanes(g).length` and names,** never
a fixed "two": Crossix's page says "Two colours are locked" even when three are (one closed earlier and two more on the
final roll, the usual way it happens: on these boards one roll locks at most two lanes, but a physical game can also
reach three). Digital checks the end after the resolve and after the bonus phase; physical checks at once (but not
while a free cross waits).

## What a page calls to draw a sheet

`sheetView(g, p)` gives one entry per lane, in board order:

```
{ id, name, closed, locked,            // locked: player p holds this lane's lock
  anyOrder, whiteOnly, lock, risky,     // lane tags: any order; no die (white sum only); has a lock; risky params or null
  crosses,                              // this lane's cross count (the lock counts as one)
  lockNeed,                             // crosses still needed before the lock may be taken (0 when it may, or no lock)
  cells: [{ index, value,               // value: the cell's number, or an array for a shared box
            marked, free, skipped, star, lock,
            choice,                     // digital choose phase, p not done: 'pick' | 'legal' | 'swap' | 'none'; else null
            picked,                     // 'white' | 'colour' | null: p's tentative pick sits here
            freeTarget }] }             // a tap here takes p's waiting free cross
```

Lane tag text is the page's (Plain sentence case, our own words), built from the data so it stays right when the data
changes: e.g. any order and white only for purple; for a risky lane "Needs {min} · {crosses}/{min}" when it only gates
the usual points (`mult` 1, `fail` 0), else "Double with {min} crosses, else nothing · {crosses}/{min}"; the lock rule
"{lockNeed} more crosses to lock".
Dice tray: two whites plus one die per lane with `die` (purple has none; a closed lane's slot is empty, as Crossix).
Penalty boxes: `board.maxPenalties`, each `-board.penalty`.

`setsView(g, p)` (a sets board only, else null): one entry per number, ascending: `{ value, lanes (the lanes with a
die), have: [bool per one of those lanes], done (a set), dead (a lane has skipped it, or is closed without it) }`. The
page draws it as a strip of tiles with a pip per colour. Nothing else about play changes, and the online view needs
nothing new (the page computes it from the game).

Other helpers, as Crossix: `cellChoice(g, p, lane, index)`, `pickOptions(g, p)`, `pickedCells(b, dice, pick)`,
`indexOf(b, lane, value)`, `isSkipped(b, sheet, l, i)`, `whiteSum`, `noPicks`, `hasPicks`, `canEnd(g, p)`. Note the
board argument (`b = boardFor(g)`) on the ones that take a sheet rather than the game. `indexOf` finds the cell that
holds a value, so a white 2 and a white 3 both land on Sprint's first red box; two sums on one box are one cell, so the
existing same-cell rules apply (the white sum and a colour sum cannot both cross it, and a crossed box is gone for both
numbers).

## Score breakdown

`score(b, sheet)`:

```
{ lanes: [points per lane],             // what each lane scores, after risky
  crosses: [n per lane], base: [plain points per lane],
  risky: [null | true (threshold met: base x mult) | false (missed: base x fail)],
  free: [free crosses per lane],
  sets: [numbers completed, ascending], setPoints,   // [] and 0 on a board without sets
  penalties, penalty,                   // count, and points off (count x board.penalty)
  total }                               // sum of lanes + setPoints - penalty
```

`standings(b, players)`: rows `{ i, rank, ...score }`, highest total first, ties keep seating order and share a rank.

## validState(g)

The trust boundary for saves, undo history and rooms. On top of Crossix's checks: `board` is a known id (a save naming a board since taken off the list, such as `classic`, is refused: the page
leaves it out of Saved games and an autosave of it opens the setup screen), `code` is a well formed board code exactly when the board is shuffled (a `'stars'` board may also have none), and every
per-lane array has that board's lane count; a lane without a lock is never closed; marks are increasing (ordered) or
unique (any order); a lock exactly when its cell is marked with enough crosses, and its lane closed; `free` is a subset
of the marks; `bonus` holds only lanes with stars, no more entries than the board has stars, and the oldest has a
target; digital: free crosses wait exactly in the bonus phase (and the bonus phase has dice); no game is over while a
free cross waits; a die only on a lane with one. The tests check every reachable state from random games on every
board in both modes and a set of tampered states per board.

## Online (`server/crossix2.js`)

Crossix's contract (`crossix-online-contract.md`) with `/api/crossix2/rooms` and these differences. Rooms carry
`kind: 'crossix2'`; codes and ids never open a Crossix or other game's room. No new migration.

- **Board**: `POST /api/crossix2/rooms` takes `{ name, board? }` (`board` a board id; missing means the first on the list,
  `scrambled`; anything else, `classic` included, is 400 `board`). The room view has `room.board`, which every
  seat sees in the lobby. The host changes it with
  `{ type: 'setBoard', board }` (lobby only: `started` once START is pressed, `not_host` for others; a bad id is 400).
  When the roll for first is decided the game starts with `newGame({ board: room.board, ... })`, so `game.board` is
  fixed for the game; a rematch keeps it; after LEAVE back to the lobby the host may change it. On a shuffled board the
  code comes from a `seed()` call of its own, never from the game seed (the seed is hidden; a code made from it would
  tell players about it), so every start and every rematch shuffles again. The view carries `game.code`, so every seat
  draws the same lanes.
- **Free cross**: `{ type: 'bonus', n, lane, index }` for your own oldest free cross in the bonus phase of roll `n`
  (`stale` for another roll, `illegal` when the engine refuses). Any version (it depends on nobody else).
- **Skip** in the bonus phase, for a seat away a minute with a free cross waiting: puts it on its first target
  (lowest lane index). Roll and choose phases as Crossix.
- `done` picks lanes are 0 to 5 by shape; the engine refuses lanes the board does not have.
- The view is Crossix's (seed, rng and others' tentative picks hidden), with `board`, `bonus` and `free` in it; the
  bonus phase hides nothing.
- Requests: the bonus phase adds one action (waking every seat's poll) per free cross, on the Bonus squares board only;
  the free plan estimate in `crossix-plan.md` grows by about one action per star crossed (8 stars per sheet on that board).

### Decisions the owner can reverse (mine, not rulings)

- Physical mode's free cross: queued on a star, taken with its own action, other marks not blocked, end waits.
- A game-ending roll still has its bonus phase (the prototype does this too).
- Online Skip takes an away player's free cross on its first target rather than losing it.
- `risky.fail` is a multiplier (0 gives nothing), so a later "lose points" variant is data.
- Switchback's green and blue are the mirror of red and yellow (the typed list repeated 4 and 5).
- The board code shows in the rules sheet, and only in a physical game (one phone or one room needs none). The setup
  screen asks for one only for Physical on a shuffled board; empty means a new board. Restart and New game shuffle
  again, so phones sharing a board share the new code again.
- The tests use Sets (Crossix's lanes and rules, plus set points) where they used Classic as the plain board.
