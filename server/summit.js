// Summit online rooms: rooms.js with this adapter (docs/plans/summit-online-contract.md). The rules are
// site/summit/engine.js; here: who may act, the server's dice, and Skip for a phone that has gone quiet. Nothing in a
// Summit game is secret: the server rolls the four dice at the moment of the roll, so there is no seed.
import { newGame, roll, choose, stop, skip, validState, MAX_ONLINE } from '../site/summit/engine.js';
import { isInt } from './rooms.js';
import { CROSSIX, applyRollOff, okRollOff, d6 } from './crossix.js';

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'roll': case 'firstRoll': return { type: a.type };
    case 'choose':
      return isInt(a.n, 0, 1e6) && Array.isArray(a.cols) && a.cols.length >= 1 && a.cols.length <= 2 && a.cols.every(c => isInt(c, 0, 10))
        ? { type: a.type, n: a.n, cols: a.cols.slice() } : null;
    case 'stop': return isInt(a.n, 0, 1e6) ? { type: a.type, n: a.n } : null;
    case 'skip': return isInt(a.seat, 0, MAX_ONLINE - 1) ? { type: a.type, seat: a.seat } : null;
    default: return null;
  }
}

function apply(room, next, seat, a, cur) {
  const g = room.game;
  if (!g) return 'not_started';
  if (g.rollOff) return applyRollOff(room, next, seat, a, cur, (first, firstRolls, names) => newGame({ names, first, firstRolls }));
  let game;
  switch (a.type) {
    case 'roll':
      if (seat !== g.turn) return 'not_your_turn';
      game = roll(g, [d6(), d6(), d6(), d6()]);
      break;
    // A choice or a stop names the roll it is for, so a late one never lands on the next roll.
    case 'choose':
      if (seat !== g.turn) return 'not_your_turn';
      if (a.n !== g.n) return 'stale';
      game = choose(g, a.cols);
      break;
    case 'stop':
      if (seat !== g.turn) return 'not_your_turn';
      if (a.n !== g.n) return 'stale';
      game = stop(g);
      break;
    // Any player ends the turn of a player whose phone has not polled for a minute, with nothing banked.
    case 'skip': {
      if (a.seat === seat || a.seat !== g.turn || !room.seats[a.seat]) return 'illegal';
      if (cur.view.room.seats[a.seat].connected) return 'not_away';
      game = skip(g);
      break;
    }
    default: return 'illegal'; // firstRoll after the roll-off included
  }
  if (game === g) return 'illegal';
  next.game = game;
  if (game.phase === 'over') next.endedAt = Date.now();
  return next;
}

export const SUMMIT = {
  kind: 'summit', max: MAX_ONLINE,
  seat: () => ({}),
  settings: () => ({}),
  roomView: () => ({}),
  seatView: () => ({}),
  parse,
  anyVersion: new Set(['firstRoll']), // a player's own first-player die does not depend on anyone else's
  start: CROSSIX.start, // Start and every rematch begin with everyone rolling for who goes first, as in Crossix
  apply,
  view: g => g,
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !validState(g)) throw new Error('bad summit state');
  },
  over: g => g.phase === 'over',
  presence: true,
};
