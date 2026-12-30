// Chain sheet online rooms: rooms.js with this adapter, Triad's shape (server/triad.js). The rules are
// site/chain/engine/; here: the host's version pick in the lobby, who may act, the server's dice, and Skip for a phone
// that has gone quiet. Nothing in a Chain sheet game is secret: the server rolls at the moment of the roll, so no seed.
import { newGame, roll, write, free, skipFree, undo, done, skip, checkState, VERSIONS, MAX } from '../site/chain/engine/core.js';
import { isInt } from './rooms.js';
import { CROSSIX, applyRollOff, okRollOff, d6 } from './crossix.js';

const BOX = /^[bgyr]\d?$/; // a box name as the version modules use them: 'b', 'r', 'g4', 'y0', 'r2'
const okVersion = v => isInt(v, 1, 5) && !!VERSIONS[v];
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // a saved (paused) room is kept 30 days

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
// Every move names the roll it is for (n), so a late one never lands on the next roll.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  const n = isInt(a.n, 0, 1e6);
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'firstRoll': case 'save': case 'resume': return { type: a.type };
    case 'setVersion': return okVersion(a.version) ? { type: a.type, version: a.version } : null;
    case 'roll': case 'skipFree': case 'undo': case 'done': return n ? { type: a.type, n: a.n } : null;
    case 'write':
      return n && Array.isArray(a.dice) && a.dice.length >= 1 && a.dice.length <= 2 && a.dice.every(i => isInt(i, 0, 2))
        && typeof a.box === 'string' && BOX.test(a.box) ? { type: a.type, n: a.n, dice: a.dice.slice(), box: a.box } : null;
    case 'free': return n && typeof a.box === 'string' && BOX.test(a.box) ? { type: a.type, n: a.n, box: a.box } : null;
    case 'skip': return isInt(a.seat, 0, MAX - 1) ? { type: a.type, seat: a.seat } : null;
    default: return null;
  }
}

function apply(room, next, seat, a, cur) {
  const g = room.game;
  if (a.type === 'setVersion') { // the host picks the version in the lobby; everyone sees it
    if (g) return 'started';
    if (seat !== 0) return 'not_host';
    next.version = a.version;
    return next;
  }
  if (!g) return 'not_started';
  // Save and exit (owner, 2026-12-30): any seated player pauses the game with every sheet kept, and anyone reopens it.
  // A paused room outlives the day-long idle cleanup through keepUntil (rooms.js). Both are no-ops when already so.
  if (a.type === 'save' || a.type === 'resume') {
    if (g.rollOff || g.phase === 'over') return 'illegal';
    if (a.type === 'save' && !room.paused) Object.assign(next, { paused: room.seats[seat].name, keepUntil: Date.now() + KEEP_MS });
    if (a.type === 'resume') { delete next.paused; delete next.keepUntil; }
    return next;
  }
  if (room.paused) return 'paused';
  if (g.rollOff) return applyRollOff(room, next, seat, a, cur, (first, firstRolls, names) => newGame({ version: room.version, names, first, firstRolls }));
  if ('n' in a && a.n !== g.n) return 'stale';
  let game;
  switch (a.type) {
    case 'roll':
      if (seat !== g.roller) return 'not_your_turn';
      game = roll(g, [d6(), d6(), d6()]);
      break;
    case 'write': game = write(g, seat, a.dice, a.box); break;
    case 'free': game = free(g, seat, a.box); break;
    case 'skipFree': game = skipFree(g, seat); break;
    case 'undo': game = undo(g, seat); break;
    case 'done': game = done(g, seat); break;
    // Anyone moves past a phone that has not polled for a minute: the roller's turn passes, or that player is done.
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

export const CHAIN = {
  kind: 'chain', max: MAX,
  seat: () => ({}),
  // The version starts as the creator's pick (V1 when none is sent) and the host may change it in the lobby.
  settings: body => body.version === undefined ? { version: 1 } : okVersion(body.version) ? { version: body.version } : 'version',
  roomView: room => ({ version: room.version, paused: room.paused ?? null }), // paused: the name of who saved it
  seatView: () => ({}),
  parse,
  // Every move but the roll and Skip is a player's own, on their own sheet: a version moved on by someone else's
  // move is no reason to refuse it. The roll number n still guards against a late move.
  anyVersion: new Set(['firstRoll', 'write', 'free', 'skipFree', 'undo', 'done', 'setVersion', 'save', 'resume']),
  start: CROSSIX.start, // Start and every rematch begin with everyone rolling for who goes first
  apply,
  view: g => g,
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !checkState(g)) throw new Error('bad chain state');
  },
  over: g => g.phase === 'over',
  presence: true,
};
