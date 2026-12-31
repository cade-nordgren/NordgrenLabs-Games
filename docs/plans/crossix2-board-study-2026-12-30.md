# Crossix II board study, 2026-12-30

How the eight Crossix II boards were chosen. The owner asked for heavy simulation "to see which boards do not ruin
the playing experience and are balanced" (see `crossix2-spec-owner-2026-12-29.md`). Everything here is bot play, not
people: treat it as strong evidence about balance and weak evidence about fun.

## Round 3: Bonus squares with chained free crosses and stars that move (2026-12-31)

The owner's ruling: a free cross on a star earns another, and the two stars of each lane are placed anew for every
game, never on a 2 or a 12. Tuned bots, the same seats and seeds as before; 200 random star layouts, 2,000 games each
at four players and 400 each at the other counts; 40,000 games a row for the fixed layouts. The bot's choice of where
a free cross goes was made to prefer a star; its choice of dice is still blind to chains. Scripts and data:
`sim-work/round3/` (REPORT.md).

Rounds per game (and the ratio to the original's 11.97 / 8.42 / 6.60 / 5.46 / 3.71):

| | 2 players | 3 | 4 | 5 | 8 |
|---|---|---|---|---|---|
| Before: stars on the 3rd and 4th cells, no chain | 12.29 (1.03) | 8.68 (1.03) | 6.58 (1.00) | 5.39 (0.99) | 3.58 (0.97) |
| Chain only, stars left where they were | 11.48 (0.96) | 8.12 (0.97) | 6.15 (0.93) | 5.05 (0.93) | 3.39 (0.91) |
| **As ruled: stars moved every game, with chain** | 12.48 (1.04) | 8.90 (1.06) | 6.81 (1.03) | 5.44 (1.00) | 3.67 (0.99) |

Games over before everyone has had five turns, percent (the original: 0.3 / 6.5 / 26.0 / 50.4 / 91.5):

| | 2 | 3 | 4 | 5 | 8 |
|---|---|---|---|---|---|
| Before | 0.2 | 6.5 | 28.8 | 52.5 | 91.4 |
| Chain only | 0.7 | 10.8 | 36.7 | 60.0 | 93.3 |
| **As ruled** | 0.0 | 2.8 | 23.0 | 50.2 | 90.8 |

- **The ruled board passes.** Game length is within 6% of the original's at every count. The chain alone, on the old
  fixed stars, would have failed on short games at four and five players; moving the stars is what fixes it, because
  stars late in a lane are reached late or not at all.
- **Free crosses** at four players: 5.2 per player per game (4.7 before), 1.1 of them from chains; the longest chain
  seen was seven. Mean score 86 (83 before, 62 on the original). First-seat wins 29.8% (30.2% before).
- **Across the 200 layouts** at four players: 6.19 to 7.46 rounds, median 6.80; none outside a quarter of the
  original's length. Short games run from 12% to 37%: one layout of 200 is over the limit (the original's share plus
  8 points) and 20 are over the warning line (plus 3). The short ones have every star early in its lane; the long
  ones have stars on the last three cells. Stars side by side make no difference.
- **Penalty endings** rise a little: 25.5 / 16.0 / 9.5 / 9.6 / 3.7% of games against the original's 19.2 / 12.8 / 7.6 /
  4.5 / 1.2.
- **Six crosses before a lock is still right** (four players, as ruled): five gives 6.02 rounds and 39% short games;
  six 6.81 and 23%; seven 7.78 and 10%, with 21% of games ending on penalties.
- **Cross-check:** 5,000 Bonus squares games and 5,000 Scrambled games replayed on the site engine (commit `ad575dd`)
  and the harness, each game on its own stars or lanes: every game identical.
- **Not done:** no bot was tuned for moving stars or values a chain when it picks dice; casual tables, 6 and 7
  players, skill edge and blowouts were not rerun. A greedy-bot table agrees on length (0.94 to 0.99 of the original's
  greedy games).

## Round 2: the owner's rulings, simulated (later on 2026-12-30)

The owner read the study and ruled on five things (their words are in the spec): no Classic board, Scrambled shuffled
for every game, a new Switchback order, a full 2 to 12 Fifth lane, and Sprint with seven boxes a lane. The sections
below this one describe the boards as they stood before those rulings; where they disagree, this section is current.
Files: `artifacts/crossix2/sim-work/round2/` (`boards.js`, `results/round2.md`, `random-scrambled.js` and its results).
The harness gained shared boxes (a cell that takes either of two numbers); Classic still replays identically on the
live engine. 40,000 games per board per player count with board-tuned bots, unless said otherwise. The original
Crossix (Classic) is the yardstick: 11.97 / 8.42 / 6.60 / 5.46 / 3.71 rounds at 2 / 3 / 4 / 5 / 8 players.

### Scrambled, shuffled for every game

400 uniform random boards, 3,000 games each at 2, 3, 4 and 5 players, Classic-tuned bots (the first study found
board-tuned bots do no better on scrambled lanes).

| players | original rounds | random boards: 5% | median | 95% | games over before everyone has had five turns: median (original) |
|---|---|---|---|---|---|
| 2 | 11.97 | 8.51 | 9.35 | 10.56 | 0% (0%) |
| 3 | 8.42 | 6.10 | 6.70 | 7.60 | 14% (6%) |
| 4 | 6.60 | 4.84 | 5.27 | 5.98 | 53% (26%) |
| 5 | 5.46 | 4.02 | 4.38 | 4.96 | 85% (50%) |

A typical random board plays about a fifth shorter than the original, and the worst twentieth a quarter shorter. The
cause is the one the first study found: the last number of a lane is its lock, and a random last number is usually a
common one. By the average number of ways to roll the four lock numbers (the original's is 1 of 36): 1 to 2 ways, 6.20
rounds at four players; 2 to 3, 5.65; 3 to 4, 5.24; 4 to 5, 4.95; 5 to 6, 4.77.

Two fixes were tried on 150 random boards each:

- **Each lane's last number is a 2 or a 12, two of each, in random lanes; the rest of each lane fully random**:
  11.96 / 8.66 / 6.85 / 5.68 rounds at 2 / 3 / 4 / 5 players, and the whole range of boards is narrow (6.67 to 7.08 at
  four players). Short games 21% at four players (original 26%). This plays like the original on every board tried.
- **Fully random, but seven crosses before a lock**: 14.39 / 11.14 / 9.29 / 7.99 rounds. Too long.

The owner chose the first fix ("Rare locks", 2026-12-30) and it is what is built.

### Switchback (the owner's order)

Red and yellow 2 11 3 10 4 9 5 8 6 7 12; green and blue the mirror. Inside every band except the first-seat test the
original also fails.

| players | rounds | forced penalties | blowouts | skill against greedy (original) |
|---|---|---|---|---|
| 2 | 12.70 | 7.5% | 32.8% | 1.90 (1.76) |
| 3 | 9.00 | 8.2% | 15.3% | 2.67 (2.34) |
| 4 | 7.00 | 8.0% | 7.2% | 3.46 (2.89) |
| 5 | 5.81 | 6.9% | 4.2% | 4.19 (3.39) |
| 8 | 3.91 | 8.2% | 1.8% | 6.28 (4.85) |

Games run 5 to 7% longer than the original, dead turns are a little rarer, and it rewards skill the most of any
board (about a fifth above the original). No casual-table run was done for this exact order; the earlier, similar
order punished reckless play.

### Fifth lane (purple 2 to 12, any order)

| players | rounds | forced penalties | purple's share of points | mean score (original) |
|---|---|---|---|---|
| 2 | 13.39 | 6.3% | 31.9% | 114 (75) |
| 3 | 9.97 | 6.0% | 36.5% | 108 (66) |
| 4 | 7.76 | 6.3% | 41.2% | 102 (62) |
| 5 | 6.37 | 6.2% | 40.9% | 98 (59) |
| 8 | 4.46 | 8.9% | 46.3% | 96 (55) |

Games run 12 to 20% longer (inside the quarter band), dead turns and blowouts fall. The one band it breaks is lane
share: purple takes any white sum it has not yet taken, so it becomes the biggest lane by far (41% of all points at
four players against a band of 12 to 40%, 46% at eight), and each colour falls to about 15%. First-seat edge at four
players: 31.4% of wins against the last seat's 19.6% (original 30.0 against 20.2). Built as ruled.

### Sprint (seven boxes a lane, some shared)

The ruling fixed the boxes; the lock rule was open. Eight rules were tried: 2, 3, 4 or 5 crosses before a lock, and
two or three locks to end. The four worth reading:

| crosses before a lock, locks to end | rounds at 2 / 3 / 4 / 5 / 8 | short games at 4 (original 26%) | forced penalties at 4 | mean score at 4 |
|---|---|---|---|---|
| 4, 2 | 6.88 / 4.97 / 3.88 / 3.25 / 2.26 | 91% | 4.4% | 34 |
| 4, 3 | 9.10 / 6.49 / 5.11 / 4.25 / 2.93 | 59% | 11.1% | 41 |
| **5, 2 (built)** | 9.65 / 7.02 / 5.44 / 4.55 / 3.29 | 48% | 6.6% | 43 |
| 5, 3 | 12.51 / 8.68 / 6.89 / 5.71 / 3.90 | 13% | 11.5% | 50 |

With the usual rule (five crosses, two locks) Sprint is 11 to 19% shorter than the original at every player count,
inside the quarter band, and true to its name; it is flagged only for short games (48% of four-player games end before
everyone has had five turns) and, at eight players, forced penalties (12.2% against 8.6%). Five crosses with three
locks to end matches the original's length and is flagged nowhere beyond a warning, at the price of a rule the owner
did not ask for. Anything under five crosses is far too short. A full lane is eight crosses, 36 points.

### Cross-check and limits of round 2

The engine cross-check (see "Cross-check of the shipped engine" below) was run again on the seven boards as built:
35,000 games (5,000 per board at 2 to 5 players, mixed bots), every one identical between the site engine and the
harness, with the legal moves compared on 600 games per board. Scrambled is compared on each game's own shuffle;
Sprint's shared boxes are included. Re-run: `node crosscheck.js 5000 600` in `sim-work/crosscheck/`.

Not done: casual-table (gap bots) or mixed-table statistics for the round 2 boards; 6 and 7 players; Physical mode,
the online adapter and undo are outside the cross-check as before.

## Method

- **Harness**: `C:/Users/cades/Projects/artifacts/crossix2/sim/` (outside the repo). A board is data plus optional
  hooks; bots are random, greedy, `gap(1)` (a cautious casual player) and a 13-weight evaluation bot tuned by self-play
  **for each board and player count**, so every board is judged under play adapted to it.
- **Checked against the real game**: Classic was replayed on the live Crossix engine with the same dice and the same
  decisions; 4,000 of 4,000 games matched exactly. The Crossix II engine was then cross-checked against the harness the
  same way on every board (see "Cross-check" below).
- **Seven families, one agent each** (five Sonnet, two Opus): rule numbers, scrambled orders, bonus squares, a fifth
  lane, risky lanes, new lane shapes, new scoring twists. Each screened widely, then ran its finalists at 40,000 games
  per player count (2, 3, 4, 5 and 8) on three tables: all tuned bots (competitive), all `gap(1)` (casual) and mixed.
  Each also seated bots that ignore the board's feature, over-commit to it, or rush locks, against the tuned bots.
- **Volume**: about 400 million games of play, plus about 250 million games of bot tuning. Family reports with every
  table are in `C:/Users/cades/Projects/artifacts/crossix2/sim-work/<family>/REPORT.md`.
- **Confirmation**: the chosen set was re-run together by the orchestrator (40,000 games per board per player count,
  tuned tables), in `sim-work/final/results/final1.md` and `final2.md`. The tables below are from that run.

## What "does not ruin the game" was taken to mean

Measured against Classic at the same player count:

| Measure | Band |
|---|---|
| Rounds per player | within 25% of Classic |
| Dead turns (the roller has nothing legal to cross) | at most Classic + 3 points |
| Games ended by penalties | at most Classic + 10 points |
| First seat's edge (best seat minus worst seat win share) | at most Classic + 3 points |
| Skill (a tuned bot's win share among greedy bots) | 0.8 to 1.5 times Classic's |
| Blowouts (winner 1.5 times the runner-up, or 30 points clear) | at most Classic + 8 points |
| Others can cross something on a roll | at least Classic - 5 points |
| Players losing a lane of 5+ crosses to someone else's lock | at most Classic + 5 points |
| Games ending before everyone had 5 turns | at most Classic + 3 points |
| Lane balance | no colour lane under 12% or over 40% of points |
| The feature matters but does not decide the game | ignoring it and over-committing both lose a little |

Classic itself fails a strict seat-fairness test (the first player wins 53.6% of two-player games, and 29.9% against
the last seat's 20.2% at four), so that test is read as "no worse than Classic".

## The eight boards

Four players, all seats tuned, 40,000 games each. Classic first.

| Board | Rounds | Dead turns | Ended by penalties | Seat spread | Skill vs greedy | Blowouts | Others can cross | Short games | Mean score |
|---|---|---|---|---|---|---|---|---|---|
| Classic | 6.60 | 9.0% | 7.6% | 9.8 | 2.89 | 7.3% | 81.1% | 26.0% | 61.8 |
| Scrambled | 6.45 | 8.2% | 5.0% | 8.1 | 2.99 | 6.0% | 81.2% | 25.1% | 61.7 |
| Switchback | 6.96 | 8.7% | 8.3% | 7.7 | 3.43 | 7.3% | 79.0% | 18.9% | 62.2 |
| Bonus squares | 6.58 | 8.7% | 7.4% | 9.6 | 3.45 | 10.1% | 81.5% | 28.8% | 83.0 |
| Fifth lane | 6.86 | 6.8% | 5.3% | 11.3 | 3.07 | 5.3% | 86.6% | 21.8% | 74.1 |
| Risky lane | 6.84 | 7.8% | 6.9% | 8.5 | 2.85 | 12.0% | 83.4% | 21.7% | 58.7 |
| Sprint | 6.60 | 9.7% | 8.4% | 8.6 | 3.06 | 8.3% | 80.2% | 24.0% | 58.3 |
| Sets | about Classic | +0.5 to +2.7 pts | about Classic | about Classic | 1.05 to 1.19 times Classic's (vs `gap(1)`) | +2 to +5 pts | about Classic | about Classic | about +9 |

Two players (Classic: 11.97 rounds, dead turns 8.0%, seat spread 7.3, blowouts 33.9%):

| Board | Rounds | Dead turns | Seat spread | Blowouts |
|---|---|---|---|---|
| Scrambled | 11.37 | 7.9% | 6.5 | 32.2% |
| Switchback | 12.47 | 7.6% | 6.2 | 33.6% |
| Bonus squares | 12.29 | 7.6% | 5.6 | 39.2% |
| Fifth lane | 12.25 | 7.2% | 7.6 | 29.7% |
| Risky lane | 12.32 | 7.6% | 6.4 | 40.6% |
| Sprint | 11.53 | 9.4% | 5.9 | 37.5% |

Eight players (online; Classic: 3.71 rounds, dead turns 8.6%, seat spread 10.4): every board is within 6% of Classic's
length; dead turns are 6.9% to 10.4%; seat spread 8.2 to 11.1.

Sets is not in the confirmation run because the harness bot cannot see set points; its row is from the scoring
family's own set-aware bot (15 scorecards: one warn, blowouts on a mixed three-player table).

### 1. Classic
The Crossix sheet, unchanged. The yardstick.

### 2. Scrambled
`red 12 10 3 9 7 6 2 5 8 4 11 · yellow 4 7 12 6 10 5 9 3 8 11 2 · green 4 6 7 12 8 3 9 5 10 11 2 · blue 9 3 5 4 10 7 2 6 8 11 12`

- 5,338 layouts screened, 3,111 of them random. **The lock numbers decide almost everything**: how common the last
  number is explains 91% of the variation in game length and 94% of the variation in short games. A lock on a 7 in
  every lane cuts a four-player game from 6.7 rounds to 4.8. No layout whose locks sit on common numbers passed (0 of
  about 2,660).
- Locks must be rare **and split**: lanes ending on a mix of 2s and 12s (or 11) passed 345 of 345 times; all four on
  the same number never passed.
- Once the locks are right, the order in between barely matters. So Scrambled is variety, not a new decision: Classic's
  best strategy plays it equally well. It slightly lowers the first seat's edge.
- Weakest point: none at 2 to 5 players; at 8 players the casual tables have slightly more short games.

### 3. Switchback
`red 2 11 3 4 10 9 5 6 8 7 12 · yellow 2 9 3 4 10 11 5 6 8 7 12 · green 11 12 5 10 4 9 8 3 6 7 2 · blue 12 11 3 10 4 9 5 8 6 7 2`

- The one scramble with a character of its own: rare numbers first, the common 6, 7 and 8 near the end, so early
  crosses cost more skips. Skill edge about 18% above Classic's, games 4 to 7% longer, fewer short games.
- Best casual table of any scramble: cautious players have fewer dead turns than on Classic (4.5% against 6.3% at four).
- Weakest point: a reckless (greedy) player at the table ends more games on penalties (50% against 31% at four on the
  mixed table). It punishes crossing everything.

### 4. Bonus squares
Stars on the 3rd and 4th squares of every lane; a star gives a free cross in another lane (the next square after your
newest cross there, never a lock); **6 crosses before a lock** on this board.

- The prototype (two stars per lane, further along, 5 before a lock) failed: about five free crosses per player, 45%
  of four-player games over before everyone had five turns (Classic 26%), dead turns 12%.
- Why: each free cross is tempo. Across 20 star layouts, each star hit per player cut rounds by about 2.4%. Free
  crosses that can lock were catastrophic (25 to 50% shorter games); making them optional did not help.
- The fix that held: fewer, earlier stars plus the 6-cross lock. Length is back within 5% of Classic at every count.
- Weakest point: the star is a gift more than a decision (a bot that ignores stars loses only about 3% of its fair
  share), blowouts are 3 to 6 points above Classic, and because locks need 6, more players lose a long lane to someone
  else's lock (the one flag in the confirmation run, strongest at 8 players).
- Alternative that makes stars a real decision (needs a small new rule): stars on the 3 and 11 squares that score 8
  points instead of giving a cross. Chasing them loses, ignoring them loses a little; dead turns rise about 2 points.

### 5. Fifth lane
Purple `2 3 6 7 9 11 12`, any order, white sum only, no die, no lock, never closes.

- The prototype's six rare numbers earned 7% of points (2.5 crosses each): decoration.
- 1,456 extra-lane designs. The lane's share of points follows its size almost by itself. Seven mixed numbers earns 12
  to 18%, used a middle amount (about 4 of 7 cells).
- It helps the players who are not rolling: others can cross something on 86.6% of rolls (Classic 81.1%), and dead
  turns fall 2 points.
- Weakest point: seat spread is 1 to 2 points above Classic at three to five players (inside the band), and
  cautious tables fill purple almost completely.
- Alternatives: purple as a full fifth colour with its own die (data only, most like Classic), or "wild odd lane"
  (3 5 7 9 11, the roller may use any two dice; cleanest statistics of all, needs a new rule).

### 6. Risky lane
Blue scores as usual with 6 or more crosses (the lock counts) and **nothing** with fewer.

- The prototype (double at 6+, else nothing) failed badly: blowouts in 42% of three-player games (Classic 15%), blue
  earning 40% of all points.
- 256 designs. Blowouts rise almost in a straight line with the multiplier: at three players x1.25 adds 11 points,
  x1.5 adds 17, x2 adds 27, x3 adds 38. **No doubling design passes.** Which lane is risky makes no difference.
- 6 is the only threshold where the gamble succeeds a middle share of the time at every player count (about 60% at
  two players down to 30% at eight).
- The chosen version keeps the gamble and drops the multiplier: blowouts are 4 to 7 points above Classic (inside the
  band), blue earns 14 to 19% of points, ignoring blue loses 13 to 15%.
- Weakest point: it is a lane with a downside and no upside, and the highest blowout rate of the eight.
- Alternative with an upside (needs per-lane points, a small engine change): "Target lane": blue is worth 35 at six
  crosses, then 2 per extra cross. Blowouts within 1 point of Classic at every count, the best statistics in the family.

### 7. Sets (new)
Classic lanes. Cross the same number in all four colours and that number is a set: 8 points each at the end.

- From 57 scoring twists (16 kinds). The pattern: almost every twist passes the bands, because scoring changes do not
  touch length or dead turns, **but most change no decisions**: for lowest-lane-doubles, streaks, races, milestones,
  buy-backs and majorities, a bot that knows the rule gains nothing over one that does not (about 1.00, never above 1.05).
- Sets is the exception: a bot that plays for sets beats set-blind bots 1.05 to 1.29 times (more with more players),
  over-committing loses (0.81 to 0.87), rushing locks loses (0.71 to 0.78). About 70% of players complete a set.
- Weakest point: blowouts 2 to 5 points above Classic. At 10 points per set the decision is bigger but blowouts warn.

### 8. Sprint (new)
Red is a short lane, `4 5 6 7 8 9 10`; the 10 is its lock; still 5 crosses before a lock; the other lanes are Classic.

- From 220 boards built on 14 lane-shape ideas. The same lesson as Scrambled: **how hard the lock is decides
  everything.** Middle-out, edges-in, turnaround and all-short lanes end games far too fast (4.8 to 6.3 rounds at
  three players against 8.4); raising the lock to 7 crosses to compensate strands players (dead turns 20 to 22%).
- Every new mechanic worked on one lane and failed on all four. Five or six lanes kill skill unless three locks end
  the game.
- A single 7-cell lane with the normal lock rule passed in every combination tried. Red earns 18% of points and is
  the cheapest lane to give up, which is its point: quick to lock, worth at most 36.
- Weakest point: dead turns are up to 1.4 points above Classic at two players.

## Passed, but not built tonight (each needs the owner's eye)

| Board | Rule | Why it waits |
|---|---|---|
| Finish the round | When the game would end, the round is finished so everyone rolled equally | Cuts the first seat's edge by about 2 points at every count, halves short games at 3 to 5 players; dead turns warn at 8 players. Changes how every board ends, so it is a ruling, not a board. With "a lane locked this round stays open until the round ends" the edge nearly vanishes (7.9 to 2.9 at two players). |
| One lock | 7 crosses before a lock, 5 penalties, the first lock ends the game | Games 14 to 30% longer, dead turns about 3 points lower, seat edge 2 to 4 points lower; blowouts 5 to 11 points higher. Data only: can be added in a minute. |
| Gate | Blue's 7 is a gate (needs 4 blue crosses, counts double); once anyone crosses it, blue's first half is shut for all | Passes every band at every count; needs about 30 lines of engine and a new cell drawing. |
| Pincer | Blue is crossed from both ends toward a centre lock on 7 that needs 7 crosses | Best at 2 to 4 players; needs two "newest cross" pointers. |
| Target lane | Blue is worth 35 at six crosses, then 2 per cross | See Risky lane. |
| Wild odd lane | Purple 3 5 7 9 11; the roller may use any two dice | See Fifth lane. |
| Weakest colour scores nothing | Your lowest lane is dropped | The only twist with a clean scorecard everywhere; the decision is small. |

## Rejected, with the number that killed each

| Idea | Number (Classic in brackets) |
|---|---|
| Any lane doubling at a threshold | blowouts 42% at three players (15%) |
| Bonus squares as first drawn | 45% of four-player games under five turns each (26%) |
| Free crosses that may lock | games 25 to 50% shorter |
| Fifth lane of six rare numbers | 7% of points |
| Scrambles with common-number locks | 4.8 rounds at four players (6.7); 0 of about 2,660 pass |
| Three locks to end the game | dead turns 14.7% (9.0%), penalty endings 26% (7.9%) |
| 3 or 4 crosses before a lock | games far too short (5.5 rounds at four players for 4) |
| All lanes short | 5.65 rounds at three players (8.42), skill 1.62 (2.34) |
| Three wide lanes | dead turns 15.3% (9.1%) |
| Five or six narrow lanes, two locks | skill 1.27 to 1.41 (2.34) |
| No 7 in any lane | others can cross on 63.5% of rolls (81.1%) |
| Catch-up bonus for the trailing player | seat spread 22 to 58 points |
| Fixed number of rolls | breaks the lock race |
| Penalty size or count changes | no measurable effect on anything |

## Cross-check of the shipped engine

An independent agent replayed the Crossix II engine (`site/crossix2/engine/`, commit `3721f94`) against the harness
with the same dice and the same decisions: 5,000 games per board at 2 to 5 players with mixed bots, each board against
both a conversion of the site's data and the exact harness board the statistics came from. **80,000 games, 0
divergences** on the eight shipped boards: every sheet, lock, free cross, penalty, end reason, score and standing
matched, the site engine never refused a harness decision, and the two engines' lists of legal picks and free-cross
targets were identical. The checker catches all 18 deliberate rule changes it was tested with. Details and the command
to re-run are in `sim-work/crosscheck/REPORT.md` (`node crosscheck.js 5000 600`).

- Three or more lanes were closed at the end of 3 to 4% of games, which is how often the original results line was wrong.
- One difference exists on an option no board uses: a free cross allowed to take a lock (`bonus.lock: true`). The site
  closes the lane at once; the harness waits until the roll's free crosses are done. If that option is ever turned on,
  the timing needs a ruling and new simulations.
- Not compared: Physical mode, the online adapter, undo, and 6 to 8 players.

## Limits

- Bots are not people. Tuned bots race for locks (24 turns per game at every player count); casual tables run longer.
  Every board was checked on both.
- The harness's standard bot does not see points that come from scoring hooks; families that used hooks wrote their
  own bots and say so in their reports.
- Six and seven players were not run (2, 3, 4, 5 and 8 were).
- Not verified at all: whether each board is fun, and how it reads on a real phone.
