# Crossix II: the owner's words, and what was decided without them

Branch `crossix2`, worktree `C:/Projects/NordgrenLabs-Games-crossix2`, game folder `site/crossix2/`. Built overnight
2026-12-29 to 2026-12-30 while the owner slept. Nothing is merged, pushed or deployed.

Playable prototype (private): https://claude.ai/artifact/E7tnMp6EcjAuYXAZk9ak33 (source
`C:\Users\cades\Projects\artifacts\crossix-boards\`). Design sheet (private):
https://claude.ai/artifact/C2ZVTVqtGxKwgAHRuDnjji (source `C:\Users\cades\Projects\artifacts\crossix2\design-sheet\`).

## The owner's words

**2026-12-29, relayed from the Project recommendations session:**

> Let's do new Crossix boards and chain sheet. Build an artifact for each in its own branch under my current Games chat

**2026-12-29, night (verbatim, typos kept):**

> run simulkations on various versions of the different boards and new boards. Be excessive. be an orchestrator of opus
> and sonnet models. focus on the statistics heavily to see which boards do not ruin the playing experience and are
> balanced.
>
> I am going to bed. I would like this to be Crossix II on Games. Use the game as it is now for a basis. Also know that
> the OG game as published has an error where if 3 or more lanes are crossed out, it only says 2 are corssed out in the
> final screen.
>
> I am going to bed so work as much as you can while I sleep

## Rulings so far

None on the boards. Every board value below was chosen from simulation statistics, not ruled by the owner.

## Decisions the owner can reverse (my calls, not rulings)

1. **Crossix II is a new game beside Crossix**, not a change to Crossix: its own folder, save keys (`nl-crossix2-*`),
   rooms kind (`crossix2`), offline cache (`crossix2-v1`) and home tile (right after Crossix, `about-10`).
2. **Everything Crossix does is kept**: Physical, Digital and Online, 1 to 5 on one phone, 2 to 8 online, the roll for
   first player, simultaneous picks, the count-up finish. The only new thing is the choice of board.
3. **The board is chosen at setup** (the host chooses in an online lobby), is fixed for the game, and a rematch keeps it.
4. **The eight boards and their values** come from the board study (`crossix2-board-study-2026-12-30.md`):
   Classic, Scrambled, Switchback, Bonus squares, Fifth lane, Risky lane, Sets, Sprint.
5. **Changes to the boards the owner saw in the prototype**, each because the first version failed the statistics:
   - Bonus squares: stars moved to the 3rd and 4th squares of every lane, and a lane needs 6 crosses (not 5) before its
     lock. The first version gave about five free crosses each and made games too short.
   - Fifth lane: purple is 2 3 6 7 9 11 12 (seven numbers), was 2 3 4 10 11 12. The first version earned 7% of points.
   - Risky lane: blue scores as usual with 6 or more crosses and nothing with fewer. **The doubling is gone**: every
     doubling version caused blowouts (42% of three-player games against Classic's 15%).
   - Scrambled: new number orders; the lanes end on 11, 2, 2 and 12.
6. **Three boards the owner has not seen**: Switchback (a second scrambled layout, rare numbers first), Sets (cross a
   number in all four colours for 8 points) and Sprint (red is a short lane, 4 to 10).
7. **Boards that passed but were left out** because they need new rules in the engine and more of the owner's time to
   judge: Gate, Pincer, Target lane, Wild odd lane, Finish the round, One lock. The study describes each.
8. **The results line counts the locked colours** in Crossix II ("Three colours are locked: red, yellow and blue.").
   The same fix for the original Crossix is its own commit (`d2bddad`, cache `crossix-v8`) so it can be shipped or
   dropped alone.
9. **Online Skip during a free cross** puts an away player's free cross on the first lane it can go in.
10. **Physical mode with stars**: crossing a star queues a free cross that the player takes by tapping a ringed cell;
    other marks are not blocked meanwhile.
