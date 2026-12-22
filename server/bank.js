// Bank online rooms: rooms.js with this adapter (docs/plans/bank-online-contract.md). The rules are site/bank/engine.js;
// here: who may act, the server's dice, and Skip for a phone that has gone quiet. Nothing in a Bank game is secret.
import { newGame, roll, decide, boo, roller, validState, MAX_ONLINE, MAX_ROUNDS } from '../site/bank/engine.js';
import { isInt } from './rooms.js';
import { CROSSIX, applyRollOff, okRollOff, d6 } from './crossix.js';

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'roll': case 'firstRoll': case 'undo': case 'boo': return { type: a.type };
    case 'decide': return isInt(a.n, 1, 1e6) && typeof a.bank === 'boolean' ? { type: a.type, n: a.n, bank: a.bank } : null;
    case 'skip': return isInt(a.seat, 0, MAX_ONLINE - 1) ? { type: a.type, seat: a.seat } : null;
    default: return null;
  }
}

function apply(room, next, seat, a, cur) {
  const g = room.game;
  if (!g) return 'not_started';
  if (g.rollOff) {
    const r = applyRollOff(room, next, seat, a, cur, (first, firstRolls, names) => newGame({ names, rounds: room.rounds, first, firstRolls }));
    if (typeof r !== 'string') r.undo = []; // a new game never undoes into the last one
    return r;
  }
  let game = g;
  switch (a.type) {
    case 'roll':
      if (g.phase !== 'roll') return 'illegal';
      if (seat !== roller(g)) return 'not_your_turn';
      game = roll(g, [d6(), d6()]);
      break;
    // A decision names the roll it is for, so a late one never lands on the next roll.
    case 'decide':
      if (a.n !== g.n) return 'stale';
      game = decide(g, seat, a.bank);
      break;
    // The host takes back answers (a mistaken bank, a continue) one at a time, back to the last roll and never over
    // it: dice stay rolled, as with on-screen dice on one phone. room.undo holds the games before each answer.
    case 'undo':
      if (seat !== 0) return 'not_host';
      if (!room.undo?.length || !validState(room.undo.at(-1))) return 'illegal';
      return Object.assign(next, { game: room.undo.at(-1), undo: room.undo.slice(0, -1), endedAt: null, rematch: [] });
    // Any player moves the game past a phone that has not polled for a minute: rolls for them, or continues for them.
    case 'boo': game = boo(g, seat); break; // once each after a seven, until the next roll
    case 'skip': {
      const k = a.seat;
      if (k === seat || !room.seats[k]) return 'illegal';
      if (cur.view.room.seats[k].connected) return 'not_away';
      if (g.phase === 'roll') game = k === roller(g) ? roll(g, [d6(), d6()]) : g;
      else game = decide(g, k, false);
      break;
    }
    default: return 'illegal';
  }
  if (game === g) return 'illegal';
  next.game = game;
  if (a.type !== 'boo') next.undo = game.n === g.n ? [...(room.undo || []), g] : []; // a roll empties it; a boo is not an answer to take back
  if (game.phase === 'over') next.endedAt = Date.now();
  return next;
}

export const BANK = {
  kind: 'bank', max: MAX_ONLINE,
  seat: () => ({}),
  settings: body => isInt(body.rounds, 1, MAX_ROUNDS) ? { rounds: body.rounds } : 'rounds',
  roomView: room => ({ rounds: room.rounds, canUndo: !!room.game && !room.game.rollOff && !!room.undo?.length }),
  seatView: () => ({}),
  parse,
  anyVersion: new Set(['decide', 'firstRoll', 'boo']), // a player's own answer (or first-player die) does not depend on anyone else's
  start: CROSSIX.start, // Start and every rematch begin with everyone rolling for who goes first, as in Crossix
  apply,
  view: g => g,
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !validState(g)) throw new Error('bad bank state');
  },
  over: g => g.phase === 'over',
  presence: true,
};
