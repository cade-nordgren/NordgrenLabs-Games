# Crossix II board study, 2026-12-30

How the eight Crossix II boards were chosen. The owner asked for heavy simulation "to see which boards do not ruin
the playing experience and are balanced" (see `crossix2-spec-owner-2026-12-29.md`). Everything here is bot play, not
people: treat it as strong evidence about balance and weak evidence about fun.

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
