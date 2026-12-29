// Lowdown online rooms: rooms.js with this adapter (docs/plans/lowdown-spec-owner-2026-12-28.md). The engine in
// site/lowdown/engine/rules.js owns every rule; here only the action shapes and which phone may send what.
// Each phone gets viewFor(state, seat): face-down values, the deck's order and the seed stay on the server.
import { newGame, turnUp, act, nextRound, viewFor, checkState, MAX, SIZE } from '../site/lowdown/engine/rules.js';
import { isInt, seed } from './rooms.js';

const STEPS = new Set(['deck', 'discard', 'toss', 'back', 'untoss']);
// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'next': return { type: a.type };
    case 'up': return isInt(a.i, 0, SIZE - 1) ? { type: a.type, i: a.i } : null; // the opening flip
    case 'move':
      if (STEPS.has(a.t)) return { type: a.type, t: a.t };
      return (a.t === 'place' || a.t === 'flip') && isInt(a.i, 0, SIZE - 1) ? { type: a.type, t: a.t, i: a.i } : null;
    default: return null;
  }
}

function apply(room, next, seat, a) {
  const g = room.game;
  if (!g) return 'not_started';
  const game = a.type === 'up' ? turnUp(g, seat, a.i)
    : a.type === 'move' ? act(g, seat, a.i === undefined ? { t: a.t } : { t: a.t, i: a.i })
    : a.type === 'next' ? nextRound(g) // anyone at the table deals the next round
    : null;
  if (!game) return 'illegal';
  next.game = game;
  if (game.phase === 'over' && g.phase !== 'over') next.endedAt = Date.now();
  return next;
}

export const LOWDOWN = {
  kind: 'lowdown', max: MAX,
  seat: () => ({}),
  settings: () => ({}),
  roomView: () => ({}),
  seatView: () => ({}),
  parse,
  anyVersion: new Set(['up']), // an opening flip does not depend on anyone else's
  start: room => newGame({ players: room.seats.map(s => s.name), seed: seed() }),
  apply,
  view: viewFor,
  check: checkState,
  over: g => g.phase === 'over',
  presence: false,
};
