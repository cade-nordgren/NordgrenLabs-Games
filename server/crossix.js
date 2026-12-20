// Crossix online rooms: rooms.js with this adapter (docs/plans/crossix-online-contract.md). The engine in
// site/crossix/engine owns every rule; here: who may act, the server's roll, picks hidden until the roll resolves, Skip.
// Tentative picks stay on the phone: a player sends their final picks once, with Done, and the engine checks them.
import { newGame, reduce, validState, rollers, rollWinner } from '../site/crossix/engine/reducer.js';
import { noPicks } from '../site/crossix/engine/moves.js';
import { MAX_ONLINE } from '../site/crossix/engine/lanes.js';
import { isInt, seed } from './rooms.js';

const lane = v => isInt(v, 0, 3);
const turn = v => isInt(v, 1, 1e6);

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'roll': case 'firstRoll': return { type: a.type };
    case 'reopen': return turn(a.n) ? { type: a.type, n: a.n } : null;
    case 'skip': return isInt(a.seat, 0, MAX_ONLINE - 1) ? { type: a.type, seat: a.seat } : null;
    case 'done': {
      const k = a.picks;
      if (!turn(a.n) || !k || typeof k !== 'object' || typeof k.penalty !== 'boolean') return null;
      const c = k.colour;
      if (!(k.white === null || lane(k.white))) return null;
      if (!(c === null || (c && typeof c === 'object' && lane(c.lane) && (c.die === 0 || c.die === 1)))) return null;
      if (k.penalty && (k.white !== null || c !== null)) return null;
      return { type: a.type, n: a.n, picks: { white: k.white, colour: c && { lane: c.lane, die: c.die }, penalty: k.penalty } };
    }
    default: return null;
  }
}

// Player p's final picks for this roll through the engine's own actions (white, colour, penalty), then their Done.
// Null when the engine refuses any of them.
function finish(g, p, k) {
  if (g.turn.phase !== 'choose' || g.turn.done[p]) return null;
  let s = structuredClone(g);
  s.turn.picks[p] = noPicks(); // what they send replaces any picks kept from before a reopen
  const steps = [
    k.white !== null && { type: 'pick', player: p, kind: 'white', lane: k.white },
    k.colour && { type: 'pick', player: p, kind: 'colour', lane: k.colour.lane, die: k.colour.die },
    k.penalty && { type: 'penalty', player: p, add: true },
    { type: 'done', player: p },
  ];
  for (const a of steps.filter(Boolean)) {
    const n = reduce(s, a);
    if (n === s) return null;
    s = n;
  }
  return s;
}

// Who goes first: before play, room.game is { rollOff: { names, rounds, cur } } and each player taps Roll on their own
// phone (firstRoll). cur holds this round's dice so far; once everyone still rolling has one, the round is kept, and
// when one player has the highest die the real game starts with them first. Ties roll again among the tied.
export const d6 = () => { const a = new Uint8Array(1); do crypto.getRandomValues(a); while (a[0] >= 252); return (a[0] % 6) + 1; };
const crossixGame = (first, rolls, names) => newGame({ mode: 'digital', names, seed: seed(), first, rolls });
function rollFirst(g, k, begin) {
  const r = structuredClone(g.rollOff), n = r.names.length, who = rollers(r.rounds, n);
  if (!who.includes(k) || r.cur[k] !== null) return null;
  r.cur[k] = d6();
  if (who.some(i => r.cur[i] === null)) return { rollOff: r };
  r.rounds.push(r.cur.map((d, i) => who.includes(i) ? d : null));
  r.cur = r.names.map(() => null);
  const w = rollWinner(r.rounds, n);
  return w === null ? { rollOff: r } : begin(w, r.rounds, r.names);
}
// begin(first, rounds, names) is the game that starts once it is decided: Crossix's here, Bank's from bank.js.
export function applyRollOff(room, next, seat, a, cur, begin = crossixGame) {
  let game = null;
  if (a.type === 'firstRoll') game = rollFirst(room.game, seat, begin);
  else if (a.type === 'skip') { // anyone rolls for a phone that has not polled for a minute
    if (a.seat === seat || !room.seats[a.seat]) return 'illegal';
    if (cur.view.room.seats[a.seat].connected) return 'not_away';
    game = rollFirst(room.game, a.seat, begin);
  } else return 'not_started';
  if (!game) return 'illegal';
  next.game = game;
  return next;
}
export function okRollOff(r) {
  if (!r || !Array.isArray(r.names) || r.names.length < 2) return false;
  const n = r.names.length;
  if (!r.names.every(x => typeof x === 'string' && x.length <= 40)) return false;
  if (!Array.isArray(r.rounds) || r.rounds.length > 100 || !Array.isArray(r.cur) || r.cur.length !== n) return false;
  const okRound = (round, who, full) => Array.isArray(round) && round.length === n
    && round.every((d, i) => who.includes(i) ? (d === null ? !full : isInt(d, 1, 6)) : d === null);
  for (let k = 0; k < r.rounds.length; k++) if (!okRound(r.rounds[k], rollers(r.rounds.slice(0, k), n), true)) return false;
  const who = rollers(r.rounds, n);
  return who.length > 1 && okRound(r.cur, who, false) && who.some(i => r.cur[i] === null);
}

function apply(room, next, seat, a, cur) {
  const g = room.game, t = g?.turn;
  if (!g) return 'not_started';
  if (g.rollOff) return applyRollOff(room, next, seat, a, cur);
  if (a.type === 'firstRoll') return 'illegal';
  let game = null;
  switch (a.type) {
    case 'roll':
      if (seat !== t.active) return 'not_your_turn';
      game = reduce(g, a);
      break;
    // Done and reopen name the roll they are for, so a late one never lands on the next roll.
    case 'done': case 'reopen':
      if (a.n !== t.n || t.phase !== 'choose') return 'stale';
      game = a.type === 'done' ? finish(g, seat, a.picks) : reduce(g, { type: 'done', player: seat, value: false });
      break;
    // Any player moves the game on past a phone that has not polled for a minute (not only the host, whose phone can die
    // too): rolls for them, or ends their choice with nothing picked (the roller then takes the penalty, as the rules give
    // for marking nothing).
    case 'skip': {
      const k = a.seat;
      if (k === seat || !room.seats[k]) return 'illegal';
      if (cur.view.room.seats[k].connected) return 'not_away';
      if (t.phase === 'roll') game = k === t.active ? reduce(g, { type: 'roll' }) : null;
      else game = finish(g, k, k === t.active ? { ...noPicks(), penalty: true } : noPicks());
      break;
    }
    default: return 'illegal';
  }
  if (!game || game === g) return 'illegal';
  next.game = game;
  if (game.status === 'over') next.endedAt = Date.now();
  return next;
}

export const CROSSIX = {
  kind: 'crossix', max: MAX_ONLINE,
  // A seat is a name and an id never reused in the room, so phones can tell which of two same-named players left.
  seat: (_, room) => ({ id: room ? Math.max(-1, ...room.seats.map(s => s.id ?? -1)) + 1 : 0 }),
  settings: () => ({}),
  roomView: () => ({}),
  seatView: s => ({ id: s.id }),
  parse,
  anyVersion: new Set(['done', 'reopen', 'firstRoll']), // a player's own picks (or first-player die) do not depend on anyone else's
  // Start (and every rematch) begins with everyone rolling for who goes first. The game's seed comes from crypto when
  // that is decided and never leaves the server.
  start: room => ({ rollOff: { names: room.seats.map(s => s.name), rounds: [], cur: room.seats.map(() => null) } }),
  apply,
  // Everything is public but the seed, the dice to come (rng) and other players' picks before the roll resolves.
  view(g, seat) {
    if (g.rollOff) return g; // nothing secret: each die is rolled when its player taps
    const { seed: _s, rng: _r, ...v } = g;
    if (v.turn?.phase === 'choose') v.turn = { ...v.turn, picks: v.turn.picks.map((k, i) => i === seat ? k : null) };
    return v;
  },
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !validState(g) || g.mode !== 'digital') throw new Error('bad crossix state');
  },
  over: g => g.status === 'over',
  presence: true,
};
