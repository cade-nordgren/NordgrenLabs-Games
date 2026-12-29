# New game harness: card and dice games

Read this first when starting a new card or dice game for games.nordgrenlabs.com. It lists what already exists and
can be reused, which game to copy for which shape, the owner's standing rules, and the steps from idea to live.
`docs/BUILD-GUIDE.md` has the full detail for each game. This file is the short map of it. Written 2026-12-29 from
the eight live games.

## The eight live games

| Game | Kind | Players | Where it plays | Layout | Copy it for |
|---|---|---|---|---|---|
| Bank (`site/bank/`) | dice, push your luck, scorekeeper | 2-12 | one phone, physical or digital dice; online | inline `index.html` + `engine.js` | a scorekeeper with a keypad, roster, Undo circle, final stats |
| Summit (`site/summit/`) | dice, push your luck, board | 2-4 | one phone or online | inline `index.html` + `engine.js` (Bank's layout) | **a new dice game**: smallest complete one-phone + online dice game |
| Crossix (`site/crossix/`) | dice, roll and write | 1-5 local, 2-8 online | physical dice, digital dice, online | `engine/*.js` + `ui/*.js` | simultaneous picks, a scoresheet, the finish count-up |
| Dots and Boxes (`site/dots/`) | other (folk) | 2 | one phone | modules | SVG boards, colour lists with measured contrast, a tutorial |
| Bomb (`site/bomb/`) | cards, shedding | 2-6 | one phone (handoff) or online | modules | **a card game with hidden hands on one phone**, picture decks per deck |
| Canadian Salad (`site/salad/`) | cards, trick-taking | 2-8 | online only | modules, own server file + table | trick-taking, a host lobby with config |
| Lowdown (`site/lowdown/`) | cards, golf style | 2-8 | online only | `engine/rules.js` + `ui/app.js` | **a new online card game**: smallest rooms adapter, `viewFor` hiding cards |
| Dragon's Keep (`site/keep/`) | board/dungeon, D12 | 1-4 | one phone | big modules + content | seeded replayable reducer, content slots (rarely the right model) |

Defaults for a new game: **dice → copy Summit**, **online card game → copy Lowdown**, **one-phone card game with
secrets → copy Bomb's handoff**.

## Shared pieces to reuse (never rewrite these)

- **`site/style.css` + `site/platform.js`**: tokens, glass, `.btn`, `<dialog class="sheet glass">` (swipe to close is
  automatic), `.segmented` + `NL.segmented`, `NL.menu`, theme, tap feedback, skeletons, `NL.saves`, `NL.identity()`,
  `NL.person()`, `NL.account(el)`, `NL.token()`. The iOS standalone height fix lives here: don't remove it.
- **Dice**: `site/crossix/ui/dice.js`. `mountDie(slot)` makes a CSS cube, `showDie(die, v, spin, k)` turns it to `v`
  (spin > 0 for a roll, `k` varies the direction per die) and resolves when settled. Honours reduced motion. Dice colours
  are the `--die`, `--die-edge`, `--pip` tokens. Server dice: `d6()` in `server/crossix.js` (unbiased).
- **Picture decks**: `site/decks/decks.js`: `DECKS` (id, name, colour), `deckOf`, `faceUrl(id, '10', 'S')`,
  `backUrl(id)`, `jokerUrl(id, 1)`. Card ids elsewhere are `<rank><suit><deck#>` (`QH0`; Bomb's `engine/cards.js`).
  The Honor and Odium decks are fan art: private site only.
- **Online rooms**: `server/rooms.js` runs every online game from one D1 table through a small adapter, with no new
  migration. Long polling, `UPDATE ... WHERE version = ?`, 6-letter codes, the lobby, START (host, 2+ seats), LEAVE,
  REMATCH (everyone votes), presence (`connected`, last seen under 60 s), idle rooms dropped after a day. Each phone gets
  only `kind.view(game, seat)`.
- **Online client**: `site/bomb/ui/net.js`. `createNet({ base: '/api/<game>/rooms', fetch, auth, doc: document,
  win: window, onView(view, version), onState('ok'|'offline'), onGone(reason) })` gives `create`/`join`/`open(id)`/
  `send(action)`/`close()`/`room`. Retries reuse the `actionId`, a 409 adopts the server's view, no polling while
  hidden. `browserAuth` is the Clerk bearer, or a per-tab `X-NL-Dev-Person` UUID on a dev Worker. `reasonText(r)` for
  errors. Lowdown's `ui/app.js` (its `auth` and `createNet` call near the top) is the smallest complete wiring, with `?as=<name>` for dev players.
- **Who goes first, dice** (roll-off): `CROSSIX.start` + `applyRollOff`/`okRollOff` in `server/crossix.js` online
  (Summit passes its own `begin`), and Crossix's `rollers`, `rollWinner`, `rollOff` in `engine/reducer.js` on one phone.
- **Offline cache**: copy `site/lowdown/sw.js`, rename the `VERSION` prefix and `FILES`. The page is network first
  (so sign-out reaches the sign-in page), files cache first. Link the game's manifest with
  `crossorigin="use-credentials"`.
- **Finish screen**: Crossix's count-up finish (rows re-sort with FLIP, the winner glows, Skip, a reload shows the end).
- **Haptics**: `navigator.vibrate` where it exists; on iPhone a hidden `<input type="checkbox" switch>` click (Crossix).
- **Wake lock** while an online game plays (Crossix, Bank).

## Owner rules every game follows

- **Original expression.** Our own name, wording, art and look. A game may implement a published game's documented
  mechanics when the owner asks, but never its name (decline trademarked names, and names close to them), card text, art
  or look.
- **Who goes first is on screen, always.** Dice games: everyone rolls a D6 (digital, or tap what a real die showed), the
  highest goes first, only the tied roll again, then seating order from the winner. Card games: everyone cuts a card,
  highest rank goes first, suits never break a tie, tied players cut again. A game may have its own rule when the owner
  rules it (Bomb: the deal; Lowdown: the highest two-card flip, ties cut). Record that ruling.
- **Phones first.** Must fit and play on an S25 Ultra (412x780, and 317x600 with large text) and an iPhone home-screen
  app (393x852, iOS 26: the page opens 59 px short until the first scroll, already fixed in shared code; never trust
  the preview for this, ask the owner for a screenshot). Also 375x667, phone landscape (667x375), light and dark. The
  main action button must never be pushed off screen: pin it (`position: sticky; bottom: 0`) on tall content.
- **Quality floor** (BUILD-GUIDE "Design system"): 44 px targets, keyboard focus, reduced motion (check before every
  `element.animate()`), reduced transparency, 3:1 contrast for game pieces measured with a test, 16 px inputs,
  safe-area insets, names via `textContent`. No `alert`/`confirm`/`prompt`. Plain sentence case, no em dashes, no
  arrows on labels, no all caps.
- **Animations must be watchable on a fast phone.** Big moments (a bomb, a bust, a clear) last 1 to 1.5 s, and a redraw
  with no new move never cuts a running animation.
- **No diagnostics left in shipped code** (debug panels, readouts, console noise).
- **Home list**: one A-Z list, a `.glass.tile` with `data-kind="cards"|"dice"|"other"` and a hidden `about-N`
  description; check the release branch's highest `about-N` before adding one.
- **Free Cloudflare plan only.** No Durable Objects, WebSockets, paid products. Rooms stay under the 50 D1 queries per
  request (`timing` in `rooms.js`).
- **Online is secret-safe by construction**: the server holds the state and seed; `viewFor` hides face-down cards,
  other hands and the deck order. No other hand ever reaches a phone, and on one phone a hidden hand never reaches the DOM
  (Bomb's handoff renders `viewFor(state, null)`).

## How a game gets built (the owner's usual flow)

1. **Spec, verbatim.** Put the owner's words in `docs/plans/<game>-spec-owner-<date>.md`, with each later ruling
   quoted and dated. Ask about real rule gaps before building (who goes first, tie rules, end condition, player count,
   one phone or online). My own calls go in a "decisions the owner can reverse" list, never presented as rulings.
2. **Prototype as claude.ai artifacts first, always two of them** (owner, 2026-12-29: "I like when games do a design
   sheet and an artifact so I can test play"; Lowdown, Summit, Triad, Chain sheet, Crossix boards were done this
   way): a design sheet (canvas) of the screens, and a playable pass-and-play artifact the owner can play alone on one
   phone. Hand both links over together. The playable one has with the rules as pure functions and
   in-page rule checks. Private to the owner. Every rule is pending until the owner rules it. Sources go in
   `C:\Users\cades\Projects\artifacts\<game>\` (or `C:\Users\cades\Projects\<game>\`) with a `RULINGS.md`.
3. **Port to the site when the owner says "add it to Games"**: branch `<game>` in its own worktree
   `C:/Projects/NordgrenLabs-Games-<game>`, a `.claude/launch.json` entry on a free port, `site/<game>/`.
   - Engine: pure functions or a reducer, plain ES module, no DOM, a seeded rng kept in state (`rng(seed)` in
     Lowdown), `newGame`, actions returning the same object (or null) when illegal, `checkState` validating anything
     loaded (saves and rooms are a trust boundary), `viewFor(g, seat)` for anything hidden.
   - Tests: `tests/<game>/*.test.js` (`node --test`), every rule and every illegal move. For online add
     `server/<game>.test.js` copied from `server/lowdown.test.js` (real Worker, local D1, throwaway keys).
   - Online: `server/<game>.js` adapter (below), one entry in the route regex and the map in `server/worker.js`.
   - Screens copy the nearest game; one phone uses `change(fn)` with undo snapshots and an autosave `nl-<game>-v1`
     stamped with `owner: NL.person()`; saves through `NL.saves` (game `<game>`).
   - Add the home tile, the BUILD-GUIDE layout line and a "<Game> specifics" entry, and its test command.
4. **Check in the browser** at the phone sizes above, light and dark, a full game, reload mid-game, two tabs online
   (`?as=alice`, `?as=bob` on a dev Worker). Clear service workers and caches between runs.
5. **Ship only on the owner's go-ahead**, each step: merge to main, copy into `release/bank-only`, deploy from a clean
   copy (`docs/runbooks/deploy.md` and the steps below), then push.

### A rooms adapter, the smallest shape (from `server/lowdown.js`)

```js
import { newGame, act, viewFor, checkState, MAX } from '../site/<game>/engine/rules.js';
import { isInt, seed } from './rooms.js';

function parse(a) { // the action as the server uses it, or null; START, LEAVE, REMATCH always pass
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': return { type: a.type };
    case 'move': return isInt(a.i, 0, 11) ? { type: a.type, i: a.i } : null;
    default: return null;
  }
}
function apply(room, next, seat, a) { // return next (changed) or a reason string
  if (!room.game) return 'not_started';
  const game = act(room.game, seat, a);
  if (!game || game === room.game) return 'illegal';
  next.game = game;
  if (game.phase === 'over') next.endedAt = Date.now();
  return next;
}
export const GAME = {
  kind: '<game>', max: MAX,
  seat: () => ({}), settings: () => ({}), roomView: () => ({}), seatView: () => ({}), // per-seat or room options
  parse, anyVersion: new Set(), // actions that may apply on any version (a player's own flip or roll)
  start: room => newGame({ players: room.seats.map(s => s.name), seed: seed() }), // or CROSSIX.start for a roll-off
  apply, view: viewFor, check: checkState, over: g => g.phase === 'over',
  presence: false, // true: a held poll that times out still sends the view, so "away" stays current for a Skip (Summit)
};
```

Dice games online: the server rolls with `d6()` at the moment of the roll (no seed needed when nothing is secret), and
choose or stop actions carry the roll number `n` so a late tap never lands on the next roll (Summit).

## Working rules in this repo

- **Never open, script or clear `localhost:8765`**: the owner plays there with real saves. Test on `127.0.0.1:<port>`.
- Other agents work here at the same time: stage files by name, commit with `git commit --only -- <paths>`, never
  `git add -A`; check `git status` for files that are not yours. Kill only processes you started (by PID).
- Line endings: some files are CRLF (Bomb's `index.html`, `ui/app.js`, `ui/logic.js`, `engine/reducer.js`,
  `docs/BUILD-GUIDE.md`, Keep's `index.html`). `sed -i` and Git Bash heredocs flip them: edit with the Edit tool or a
  byte-safe Python replace, and compare `git diff --stat` with `--ignore-cr-at-eol` before committing.
- Bump the game's `sw.js` `VERSION` on every release, and every offline game's when a shared precached file changes
  (`platform.js`, `style.css`, `config.js`, `decks.js`).
- Stop dev servers before `npm test` in `server/`, wrap it in `timeout`; `bomb-client.test.js` "expired cached token"
  can fail on timing in a full run and passes alone.
- **Deploying** (owner's go-ahead each time): commit on the game branch, `git merge --ff-only` (or merge) into main,
  in `C:/Projects/NordgrenLabs-Games-release` run `git checkout main -- site server tests` for your paths and
  `git commit --only -- <paths>`; right before deploying re-read the release tip and `wrangler deployments list` (other
  sessions deploy the same branch); deploy from a clean detached worktree of the release tip in the scratchpad
  (`npm ci`, `npm run check`, `npm run deploy`, plus `npm run db:migrate` first if there is a new migration); curl the
  pages (401) and `/manifest.webmanifest` (200); remove the worktree; push main, the game branch and
  `release/bank-only`. Record the version id and the previous one.
- Report what was not verified: real phones, signed-in live play, offline install.

## Fork starter

To start a new game in a fork, say: "New game: <name>. <rules or idea>. Cards or dice, how many players, one phone or
online." The fork should read this file, ask about the rule gaps listed in step 1, then build the claude.ai prototype
before touching the site.
