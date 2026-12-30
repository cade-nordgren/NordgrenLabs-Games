# Chain sheet on the Games site: spec (2026-12-29)

Chain sheet is a roll-and-write dice game: three dice, four colored zones, and boxes or lines with a dot that give a free mark, so marks can set off chains. The prototype is in `C:/Users/cades/Projects/artifacts/chain/` (five versions, V1 to V5). This page says what the site build does and what the owner still has to decide.

## Rules status

**Every rule in all five versions is pending the owner's ruling.** The site plays the prototype's rules exactly as they stand, ported into `site/chain/engine/` and checked by the prototype's own self-checks (`tests/chain/versions.test.js`). Nothing here approves them.

**Flag for the owner, not decided here:** V1 closely follows the zones of a published color-zone roll-and-write (rising numbers, a matching grid, triples, a capped sum). The wording, sheet and look are our own, but the zone design is close. V2 to V5 change every zone except yellow. The owner should decide whether V1 stays, changes or goes before any wider release.

## What the owner asked

> "Let's redesign the screen to fit on an iphone bit also show all the players. Look at Crossix for this. I think that youy should be able to see other player's screens. Also, if the game is on your turn, make it visibly apperent. This will be played primarily online." (owner, 2026-12-29)

Asked where online play should live, the owner chose **"Online on the Games site"**. Asked what should replace the outlines around grouped boxes, the owner chose **"Space and a faint tray"**.

## The shared turn (all versions)

- The roller rolls three dice. A number is one die, or two dice added (2 to 12).
- Everyone marks the same roll on their own sheet. The roller writes up to two numbers from different dice; everyone else writes one. Anyone may pass, but a roller who writes nothing takes a cross (minus 3).
- A filled box (or a finished line, pair, band or pot) with a colored dot gives a free mark in that color's zone at once. Free marks can chain.
- Yellow is the same in every version: four rows of three; the first number in a row sets it, and the row then takes only that number. A full row scores its number.
- Blue always has eight boxes and scores 1, 2, 4, 7, 10, 14, 19, 25 for 1 to 8 filled.
- Rolls: `players × round(16 / players)` (16, 16, 15, 16, 15 for 1 to 5 players), so everyone rolls the same number of times. Highest total wins; a tie is shared.
- Who goes first: everyone rolls one die, highest goes first, only a tie rolls again (Crossix's roll-off). Then seat order.

## The five versions

| Version | Blue | Green | Red |
|---|---|---|---|
| V1 Original | Each number higher than the last | A 3×3 grid of numbers; write a number in its box. 5 per full row or column | Any numbers; scores the total, but nothing over 30 |
| V2 Zigzag | Any first, then higher, lower, higher and so on | Five pairs; the bottom needs 13 minus the top. 4 per pair | Three pots, targets 8, 12, 16; hit exactly to score the target |
| V3 Weave | Odd and even in turn, no repeats | Six boxes taking multiples of 4 to 9. 3 a box, 5 more for all six | Each number within 1 of the last; 1, 3, 6, 10, 15, 21 |
| V4 Gaps | Each number at least 4 from the last | Bands Low 1-4, Middle 5-8, High 9-12. 1 a box, 4 for a full band | Two hands to 15; exactly 15 scores 15, over is 0, an unfinished 11-14 scores its total |
| V5 Remix | Odd and even in turn, no repeats | Bands as V4 | Pots 8, 12, 16 as V2 |

Each version's dots and free-mark rules are in its rules sheet on the site (menu, Rules) and in `site/chain/engine/vN.js`.

## What the site build does

- **Modes:** This phone (1 to 5 players, passed round) and Online (2 to 5, each on their own phone, rooms with a six-letter code).
- **Version picker:** the five board pictures from the prototype, the chosen one large with its zone rules, tap to enlarge. Online the host picks in the lobby and everyone sees the pick.
- **Play screen (the owner's ask):** fits without scrolling at 393×793, 412×780, 375×667 and 317×600, light and dark.
  - Crossix's chips at the top: every player's full name (ellipsis if long) and live score, a dot on the roller, a check when someone is done. Tap a chip to see that player's sheet, read only, live online; the main button becomes "Back to your sheet". Your own chip says "You".
  - Your move online: Lowdown's treatment, a blue glow on the screen and a ring round your sheet, the prompt in blue, and one buzz when your move starts. While you wait your sheet rests dimmer and the status says who you are waiting for. Reduced motion turns the animations off.
  - Grouped boxes (yellow triples, V2 pairs and pots, V4 and V5 bands, V4 hands, V5 pots) sit on a faint tray, no outlines.
- **Online turn flow:** the roller taps Roll (the server rolls), then everyone marks at once and taps Done. Every move names the roll number. Undo resets your turn until you tap Done. A player away a minute can be skipped by anyone. Start, Leave and Rematch work as in Triad.
- **Who goes first** uses Crossix's spinning dice, on one phone and online.
- **Finish:** Crossix's count-up, zone by zone, then the ranking. Menu: Games, Scores, Exit (save and exit on one phone), New game, Rules, Settings.

## Decisions the owner can reverse

1. The roll number counts roll slots: a skipped quiet roller uses one up, with no cross.
2. A skipped marker keeps the marks they made and loses any free marks still waiting; no cross.
3. The version is chosen when a room is made (V1 if none), the host may change it in the lobby, and a rematch keeps it.
4. Online everyone marks at the same time. On one phone the order is the roller, then seat order, with no hand-off screen (the prototype has none).
5. One phone allows a solo game (as the prototype does); online needs 2 to 5.
6. The your-move glow and buzz are online only; on one phone the status line names whose move it is.
7. Undo resets the whole turn (as the prototype), not one mark.
8. The prototype's "no room for the free mark" message is not shown; a free mark with no open box is dropped quietly.
9. Chips shrink to about four letters of a long name before the row scrolls sideways, never to initials.
10. The home tile sits under Dice, alphabetical, as "Chain sheet".
