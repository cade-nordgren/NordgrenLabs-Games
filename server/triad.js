// Triad online rooms: rooms.js with this adapter, the same shape as Summit's (server/summit.js). The rules are
// site/triad/engine.js; here: who may act, the server's dice, and Skip for a phone that has gone quiet. Nothing in a
// Triad game is secret: the server rolls at the moment of the roll, so there is no seed.
import { newGame, roll, reroll, write, miss, pass, skip, validState, COLORS, LEN, MAX_ONLINE } from '../site/triad/engine.js';
import { isInt } from './rooms.js';
import { CROSSIX, applyRollOff, okRollOff, d6 } from './crossix.js';

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
// Every move after a roll names the roll it is for (n), so a late one never lands on the next roll.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  const n = isInt(a.n, 0, 1e6);
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'firstRoll': return { type: a.type };
    case 'roll':
      return Array.isArray(a.picked) && a.picked.length === 3 && a.picked.every(x => typeof x === 'boolean') ? { type: a.type, picked: a.picked.slice() } : null;
    case 'reroll': case 'miss': case 'pass': return n ? { type: a.type, n: a.n } : null;
    case 'write': return n && COLORS.includes(a.color) && isInt(a.i, 0, LEN - 1) ? { type: a.type, n: a.n, color: a.color, i: a.i } : null;
    case 'skip': return isInt(a.seat, 0, MAX_ONLINE - 1) ? { type: a.type, seat: a.seat } : null;
    default: return null;
  }
}

function apply(room, next, seat, a, cur) {
  const g = room.game;
  if (!g) return 'not_started';
  if (g.rollOff) return applyRollOff(room, next, seat, a, cur, (first, firstRolls, names) => newGame({ names, first, firstRolls }));
  if ('n' in a && a.n !== g.n) return 'stale';
  let game;
  switch (a.type) {
    case 'roll':
      if (seat !== g.roller) return 'not_your_turn';
      game = roll(g, a.picked, [d6(), d6(), d6()]);
      break;
    case 'reroll':
      if (seat !== g.roller) return 'not_your_turn';
      game = reroll(g, [d6(), d6(), d6()]);
      break;
    case 'miss':
      if (seat !== g.roller) return 'not_your_turn';
      game = miss(g);
      break;
    case 'write': game = write(g, seat, a.color, a.i); break;
    case 'pass': game = pass(g, seat); break;
    // Anyone moves past a phone that has not polled for a minute: the roller's turn passes, or that player passes.
    case 'skip':
      if (a.seat === seat || !room.seats[a.seat]) return 'illegal';
      if (cur.view.room.seats[a.seat].connected) return 'not_away';
      game = skip(g, a.seat);
      break;
    default: return 'illegal'; // firstRoll after the roll-off included
  }
  if (game === g) return 'illegal';
  next.game = game;
  if (game.phase === 'over') next.endedAt = Date.now();
  return next;
}

export const TRIAD = {
  kind: 'triad', max: MAX_ONLINE,
  seat: () => ({}),
  settings: () => ({}),
  roomView: () => ({}),
  seatView: () => ({}),
  parse,
  // A player's own first-player die, write or pass depends on nobody else's move, so a version moved on by
  // another player's write is no reason to refuse it. The roll number n still guards against a late move.
  anyVersion: new Set(['firstRoll', 'write', 'pass']),
  start: CROSSIX.start, // Start and every rematch begin with everyone rolling for who goes first
  apply,
  view: g => g,
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !validState(g)) throw new Error('bad triad state');
  },
  over: g => g.phase === 'over',
  presence: true,
};
