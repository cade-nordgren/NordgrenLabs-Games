# Lowdown: owner rulings (2026-12-28)

Lowdown is a golf-style card game for 2 to 8 players, each on their own phone, built first as a claude.ai artifact and
then brought into Games at the owner's request ("add it to the Games app"). It implements the documented procedures of
an existing tabletop game in our own code, with an original name, wording and card design (decisions log: original
expression, faithful mechanics where asked).

## Rules as built

- A deck of 150 cards: five -2s, ten -1s, fifteen 0s and ten each of 1 to 12. Owner asked: "Does the deck reflect a real
  deck with the same number of each number?" Yes, this count.
- Each player gets 12 face-down cards in 3 rows of 4. One card starts the discard pile.
- To start each round everyone turns over two of their own cards.
- **Who goes first, every round** (owner: "Let's have it so the player with the highest two card sum of the first two
  flipped is the one who goes first"): the highest total of those two cards. A tie is settled by cutting cards from a
  fresh deck: highest cut goes first, tied players cut again. This is Lowdown's own rule and replaces the house card-game
  rule (cut a card) for this game; the cut only breaks ties. The ender of the last round no longer goes first.
- A turn: take the top discard (it must be swapped into your grid) or draw from the deck (swap it in, or discard it and
  turn over one face-down card). What is swapped out goes face up on the discard pile.
- Three face-up cards of the same value in a column clear onto the discard pile. **The cleared column is removed**, on
  your board and on everyone's small boards, so a grid closes up to 3 columns, then 2 (owner: "getting rid of column 2
  moves the board to a 3x3").
- When someone has every card face up, everyone else gets one more turn; then all cards are shown and counted. The ender
  scores double if above zero and someone else scored the same or less.
- First to 100 ends the game; lowest total wins.

## Undo (owner: "give the option to not discard or undo discard ... Users cannot un-draw a card")

- **Put back**: a card taken from the discard pile can be put back until it is placed.
- **Take back**: a drawn card that was discarded can be taken back into the hand until a card is turned over.
- A deck draw can never be undone: it showed a new card.

## Table

- All boards show at the top in turn order; yours is always outlined, the one to move is highlighted, and each shows the
  sum of its face-up cards top right.
- The move lands first, then the turn passes (a short hand-off), so the pile and the board never change before the turn
  highlight.
- Motion: the deal, flips, swaps, the discard landing, columns lifting away, and a staggered reveal at the round end
  before the scores open. None under reduced motion.
- Look: Midnight card backs, hairline edges on face-up cards in light mode, value colours -2/-1 purple, 0 blue, 1 to 4
  green, 5 to 8 yellow, 9 to 12 red (owner, 2026-12-27/28 on the design canvas).

## Online

Online only (owner). Rooms are `server/rooms.js` with the adapter `server/lowdown.js` (a room's state carries
`kind: 'lowdown'`), the client is Bomb's `ui/net.js` with `base: '/api/lowdown/rooms'`. Actions: `up` (an opening flip,
`i`), `move` (`t`: deck, discard, place `i`, toss, flip `i`, back, untoss), `next` (anyone deals the next round),
`START`, `REMATCH` (everyone votes), `LEAVE` (lobby or after the game). Each phone gets `viewFor(state, seat)`: face-down
values are `null`, the deck is only its size, the seed never leaves the server. The drawn card is public, as at a table.
No saves, no undo beyond the two above, no skipping an away player (not built yet).
