# Crossix II: the owner's words, and what was decided without them

Branch `crossix2`, worktree `C:/Projects/NordgrenLabs-Games-crossix2`, game folder `site/crossix2/`. Built overnight
2026-12-29 to 2026-12-30 while the owner slept.

**Shipped 2026-12-30** on the owner's "Ship it": main `08441e0`, release `11de8fe`, live version `0ca56d7c` (previous
`3675281b`), caches `crossix2-v1` and `crossix-v9` (the original's lock-count fix went with it). Player-facing text
uses the spelling color, the owner's rule from main. Not verified: real phones, signed-in live play, offline install.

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

**2026-12-30, after reading the study (verbatim, typos and line breaks kept):**

> Remove Classic from Crossix II boards - Crossix I covers this.
>
> Can the scrambled board be completely random on every row every time the game is opened? Each player receiving the
> same board.
>
> The switchback should be red abd yellow as
> 2,11,3,10,4,9,5,8,6,7 with 12 lock
> green and blue
> 12,3,11,4,10,5,9,4,8,5,7,6 with 2 lock
>
> The fifth lane should be a full 2-12
>
> Make sprints have less boxes:
> (2-3), (4-5), (6), (7), (8), (9-10), (11-12)
> (12-11), (10-9), (8), (7), (6), (5-4), (3-2)

**2026-12-30, asked "Keep each Scrambled lane's last number to a 2 or a 12?" after the round 2 statistics:**

> Rare locks

**2026-12-31, with a screenshot of a Fifth lane game on a phone in landscape:**

> Remove the purple row title thing about any order. Authorized to then push and deploy and merge.

**2026-12-31, with a screenshot of a finished online Bonus squares game:**

> On bonus squares, if you select a bonus box as a bonus box, trigger the second bonus box. They should chain react. Also randomize the location every game. But always 2 per row never on 2 or 12 and the same for everyone within the game

## Rulings so far

Nine: five from the first message of 2026-12-30 above (commits `299c530` to `6a446cf`), "Rare locks", the purple row tag, and two for Bonus squares. The statistics for each are
in the study's "Round 2" section.

1. **No Classic board.** Seven boards: Scrambled, Switchback, Bonus squares, Fifth lane, Risky lane, Sets, Sprint.
2. **Scrambled is shuffled for every game**, each lane a random order of 2 to 12, the last number the lock. By the
   "Rare locks" ruling each lane's last number is a 2 or a 12, two lanes of each, in random lanes; the other ten
   numbers of a lane are in any order. Everyone in a game plays the same shuffle: it is part of the game state, as
   a five-character board code. Online and Digital need nothing more; in Physical mode on several phones, the others
   type the first phone's board code at setup (it is shown in Rules).
3. **Switchback**: red and yellow 2 11 3 10 4 9 5 8 6 7 then the 12 lock; green and blue 12 3 11 4 10 5 9 6 8 7 then
   the 2 lock.
4. **Fifth lane**: purple is the full 2 to 12 (still any order, white sum only, no die, no lock).
5. **Sprint**: seven boxes a lane, some shared by two numbers: red and yellow 2-3, 4-5, 6, 7, 8, 9-10, 11-12; green
   and blue 12-11, 10-9, 8, 7, 6, 5-4, 3-2. A shared box takes either number, once.
6. **No tag over the purple row** (2026-12-31). "Any order, white sum only" is no longer printed over the lane; the
   Rules sheet and the lane's spoken label still say it. The Risky lane keeps its tag.
7. **Bonus squares: free crosses chain** (2026-12-31). A free cross that lands on a star earns another free cross,
   and so on. The new one comes from that star's lane, so it goes in a different lane.
8. **Bonus squares: the stars move every game** (2026-12-31). Two a lane, each lane drawn on its own, never on a 2 or
   a 12, the same for everyone in the game. They come from a board code, as Scrambled's lanes do: Online and Digital
   need nothing more; in Physical mode on several phones the others type the first phone's code. A rematch, Restart
   and New game place them anew. A Bonus squares game saved before this ruling keeps its old stars (third and fourth
   cells) but chains.

Every other board value is still a simulation choice, not a ruling.

## Decisions the owner can reverse (my calls, not rulings)

1. **Crossix II is a new game beside Crossix**, not a change to Crossix: its own folder, save keys (`nl-crossix2-*`),
   rooms kind (`crossix2`), offline cache (`crossix2-v1`) and home tile (right after Crossix, `about-10`).
2. **Everything Crossix does is kept**: Physical, Digital and Online, 1 to 5 on one phone, 2 to 8 online, the roll for
   first player, simultaneous picks, the count-up finish. The only new thing is the choice of board.
3. **The board is chosen at setup** (the host chooses in an online lobby), is fixed for the game, and a rematch keeps it.
4. **The boards' values that the owner has not ruled on** come from the board study
   (`crossix2-board-study-2026-12-30.md`): Bonus squares' six-cross lock (its stars are ruled: rulings 7 and 8), the Risky lane's threshold, Sets'
   8 points. (Classic was on the list until the ruling of 2026-12-30 removed it.)
5. **Changes to the boards the owner saw in the prototype**, each because the first version failed the statistics:
   - Bonus squares (the stars are superseded by rulings 7 and 8): stars moved to the 3rd and 4th squares of every lane, and a lane needs 6 crosses (not 5) before its
     lock. The first version gave about five free crosses each and made games too short.
   - Fifth lane: superseded by ruling 4 (the full 2 to 12).
   - Risky lane: blue scores as usual with 6 or more crosses and nothing with fewer. **The doubling is gone**: every
     doubling version caused blowouts (42% of three-player games against Classic's 15%).
   - Scrambled: superseded by ruling 2 (shuffled for every game).
6. **One board the owner has not ruled on at all**: Sets (cross a number in all four colours for 8 points).
   Switchback and Sprint now have rulings.
7. **Boards that passed but were left out** because they need new rules in the engine and more of the owner's time to
   judge: Gate, Pincer, Target lane, Wild odd lane, Finish the round, One lock. The study describes each.
8. **The results line counts the locked colours** in Crossix II ("Three colours are locked: red, yellow and blue.").
   The same fix for the original Crossix is its own commit (`d2bddad`, cache `crossix-v8`) so it can be shipped or
   dropped alone.
9. **Online Skip during a free cross** puts an away player's free cross on the first lane it can go in.
10. **Physical mode with stars**: crossing a star queues a free cross that the player takes by tapping a ringed cell;
    other marks are not blocked meanwhile.
11. **Switchback's green and blue lanes are read as the mirror of red and yellow** (12 3 11 4 10 5 9 6 8 7, lock 2). The
    owner's typed list repeats 4 and 5 and has twelve numbers; a lane holds each number once. To confirm.
12. (Ruled: "Rare locks". Scrambled's locks are a 2 or a 12, two of each. With any number as the lock a typical game
    ran about a fifth shorter than the original's.)
13. **Sprint keeps the usual lock rule**: five crosses before a lock, two locks end the game. Four crosses made games
    41% shorter than the original's at four players; five makes them 18% shorter. Five crosses with three locks to end
    matches the original's length, if a longer Sprint is wanted.
14. **A board code for Physical play on several phones** (Scrambled only): optional field at setup, shown in Rules.
    Restart and New game shuffle again, so the phones share the new code.
15. **A shared box is printed "2-3"** and read aloud as "2 or 3".
