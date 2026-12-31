// The whole game as a serialisable reducer: reduce(state, action) returns a new state, or the same state object when
// the action is not legal now. State is plain JSON, so it can be autosaved, undone by snapshot, or sent over a wire.
// The board is carried by id (g.board), with its board code on a shuffled board (g.code), and fixed for the game;
// every rule comes from its definition in boards.js (boardFor).
import { BOARDS, boardOf, boardFor, isCode, codeFrom, MAX_ONLINE, emptySheet, isLockCell, laneCloses, takesColour, isStar, lastIndex } from './boards.js';
import { canMark, applyPicks, noPicks, canEnd, cellChoice, bonusTargets } from './moves.js';

// Seeded PRNG (mulberry32) kept in state, so undo then roll again gives the same dice: no fishing for a better roll.
export function rand(g) {
  let t = g.rng = (g.rng + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
const d6 = g => 1 + Math.floor(rand(g) * 6);

// Who goes first: everyone rolls a D6, the highest goes first, and only those tied for the highest roll again. rounds
// holds one array per round with a die per player (null for a player out of that round).
export function rollers(rounds, n) {
  const last = rounds.at(-1);
  if (!last) return [...Array(n).keys()];
  const top = Math.max(...last.filter(d => d !== null));
  return last.flatMap((d, i) => d === top ? [i] : []);
}
export const rollWinner = (rounds, n) => { const r = rollers(rounds, n); return r.length === 1 ? r[0] : null; };
// The whole roll for first player at once: die() gives 1 to 6.
export function rollOff(n, die) {
  const rounds = [];
  while (rollWinner(rounds, n) === null) {
    const who = rollers(rounds, n);
    rounds.push([...Array(n).keys()].map(i => who.includes(i) ? die() : null));
  }
  return rounds;
}

// first: the player who won the roll for first player (rolls); play goes round in seating order from them.
// code: a shuffled board's board code (boards.js); without one it comes from the seed, leaving the dice as they are.
export function newGame({ board = BOARDS[0].id, mode, names, seed, first = 0, rolls = [], code }) {
  const b = boardOf(board);
  if (!b) throw new Error(`no such board: ${board}`);
  if (code !== undefined && !isCode(code)) throw new Error(`not a board code: ${code}`);
  return {
    v: 1, board, mode, seed: seed | 0, rng: seed | 0, first,
    ...(b.shuffle && { code: code ?? codeFrom(seed | 0) }),
    ...(rolls.length && { rolls }),
    players: names.map(name => emptySheet(b, name)),
    closed: b.lanes.map(() => false),
    status: 'playing',
    // Digital only. phase: roll, choose (everyone picks at once, each taps Done), bonus (free crosses earned on the
    // roll are taken), over. picks and done are per player during choose and empty otherwise.
    turn: mode === 'digital' ? { n: 1, active: first, phase: 'roll', dice: null, picks: [], done: [] } : null,
  };
}

// Every closed lane, by index: the page names them all (three or more can close on one roll).
export const closedLanes = g => g.closed.flatMap((c, l) => c ? [l] : []);
const pendingFree = g => g.players.some(p => p.bonus.length);

export function endReason(g) {
  const b = boardFor(g);
  return g.players.some(p => p.penalties >= b.maxPenalties) ? 'penalties'
    : closedLanes(g).length >= b.locksToEnd ? 'locks' : null;
}

// The end waits for free crosses already earned (they belong to the roll that earned them).
function checkEnd(g) {
  if (!endReason(g) || pendingFree(g)) return;
  g.status = 'over';
  if (g.turn) g.turn.phase = 'over';
}

// A free cross with nowhere to go is lost: drop each player's oldest until it has a target.
function pruneFree(g) {
  g.players.forEach((s, p) => { while (s.bonus.length && !bonusTargets(g, p).length) s.bonus.shift(); });
}

// Marks a cell already known to be legal. A star earns a free cross (a free cross only when the board chains them);
// a lock closes the lane at once (physical marks and free crosses; a roll's picks close at its resolve instead).
function mark(g, b, p, l, i, free = false) {
  const sheet = g.players[p], ln = b.lanes[l];
  sheet.marks[l].push(i);
  if (free) sheet.free[l].push(i);
  if (isStar(ln, i) && (!free || b.bonus.chain)) sheet.bonus.push(l);
  if (!isLockCell(ln, i)) return;
  sheet.locks[l] = true;
  g.closed[l] = true;
}

const isLane = (b, l) => Number.isInteger(l) && l >= 0 && l < b.lanes.length;

function step(g, a) {
  const t = g.turn, b = boardFor(g);
  switch (a?.type) {
    case 'mark': { // physical: any player, any legal cell
      if (g.mode !== 'physical' || !g.players[a.player] || !canMark(b, g.players[a.player], g.closed, a.lane, a.index)) return false;
      mark(g, b, a.player, a.lane, a.index);
      pruneFree(g);
      break;
    }
    case 'bonus': { // a free cross: the player's oldest, on one of its targets (digital: in the bonus phase only)
      const s = g.players[a.player];
      if (!s || (g.mode === 'digital' && t.phase !== 'bonus')) return false;
      if (!bonusTargets(g, a.player).some(x => x.lane === a.lane && x.index === a.index)) return false;
      s.bonus.shift();
      mark(g, b, a.player, a.lane, a.index, true);
      pruneFree(g);
      if (g.mode === 'digital') {
        if (!pendingFree(g)) nextRoll(g);
        return true;
      }
      break;
    }
    case 'penalty': { // physical: add one or take one back; digital: the active player ticks or unticks this roll's penalty
      const p = g.players[a.player];
      if (g.mode === 'digital') {
        if (!p || t.phase !== 'choose' || a.player !== t.active || t.done[a.player] || !!t.picks[a.player].penalty === !!a.add) return false;
        t.picks[a.player] = a.add ? { ...noPicks(), penalty: true } : { ...t.picks[a.player], penalty: false }; // ticking clears the picks
        return true;
      }
      if (!p) return false;
      if (a.add ? p.penalties >= b.maxPenalties : p.penalties <= 0) return false;
      p.penalties += a.add ? 1 : -1;
      break;
    }
    case 'close': { // physical: a lane locked by someone not on this device; toggles while nobody here holds its lock
      if (g.mode !== 'physical' || !isLane(b, a.lane) || !laneCloses(b.lanes[a.lane]) || g.players.some(p => p.locks[a.lane])) return false;
      g.closed[a.lane] = !g.closed[a.lane];
      pruneFree(g);
      break;
    }
    case 'roll': {
      if (g.mode !== 'digital' || t.phase !== 'roll') return false;
      const w = [d6(g), d6(g)];
      t.dice = { w, c: b.lanes.map((ln, l) => takesColour(ln) && !g.closed[l] ? d6(g) : null) }; // closed lanes roll no die
      Object.assign(t, { phase: 'choose', picks: g.players.map(noPicks), done: g.players.map(() => false) });
      return true; // nothing to check: a roll ends nothing
    }
    case 'pick': // one player's tentative pick: kind white (anyone) or colour (active player, with die 0 or 1)
    case 'unpick': {
      if (g.mode !== 'digital' || t.phase !== 'choose' || !g.players[a.player] || t.done[a.player]) return false;
      const cur = t.picks[a.player];
      let next;
      if (a.type === 'unpick') {
        if (a.kind !== 'white' && a.kind !== 'colour') return false;
        next = { ...cur, [a.kind]: null };
      } else if (a.kind === 'white') {
        if (!isLane(b, a.lane)) return false;
        next = { ...cur, white: a.lane, penalty: false };
      } else if (a.kind === 'colour') {
        if (a.player !== t.active || !isLane(b, a.lane) || (a.die !== 0 && a.die !== 1)) return false;
        next = { ...cur, colour: { lane: a.lane, die: a.die }, penalty: false };
      } else return false;
      if (JSON.stringify(next) === JSON.stringify(cur) || !applyPicks(b, g.players[a.player], g.closed, t.dice, next)) return false;
      t.picks[a.player] = next;
      return true;
    }
    case 'choose': { // a tap on a cell while choosing: add, move, swap or take back a pick (see cellChoice)
      if (g.mode !== 'digital' || t.phase !== 'choose' || !g.players[a.player]) return false;
      const c = cellChoice(g, a.player, a.lane, a.index);
      if (c.state === 'none') return false;
      t.picks[a.player] = c.pick;
      return true;
    }
    case 'done': { // a player is finished choosing (value false reopens); once everyone is, the roll resolves
      const value = a.value !== false;
      if (g.mode !== 'digital' || t.phase !== 'choose' || !g.players[a.player] || t.done[a.player] === value) return false;
      if (value && !canEnd(g, a.player)) return false; // the active player ends with a pick or a penalty
      t.done[a.player] = value;
      if (t.done.every(Boolean)) resolve(g);
      return true;
    }
    default: return false;
  }
  checkEnd(g); // physical mode ends the moment a condition holds (and no free cross is waiting)
  return true;
}

// Everyone is done: picks become marks, every lane locked this roll closes (several players may lock the same one),
// the active player's ticked penalty counts, stars crossed earn free crosses (the bonus phase), then the end check,
// then the next player's roll.
export function resolve(g) {
  const t = g.turn, b = boardFor(g), locked = new Set();
  g.players.forEach((p, i) => {
    const r = applyPicks(b, p, g.closed, t.dice, t.picks[i]);
    if (!r) return; // cannot happen for a validated state; never mark anything illegal
    p.marks = r.marks;
    p.locks = r.locks;
    p.bonus.push(...r.stars);
    r.locked.forEach(l => locked.add(l));
  });
  for (const l of locked) g.closed[l] = true;
  if (t.picks[t.active].penalty) g.players[t.active].penalties = Math.min(b.maxPenalties, g.players[t.active].penalties + 1);
  Object.assign(t, { picks: [], done: [] });
  pruneFree(g);
  if (pendingFree(g)) t.phase = 'bonus';
  else nextRoll(g);
}

function nextRoll(g) {
  const t = g.turn;
  t.phase = 'roll';
  checkEnd(g);
  if (g.status === 'over') return;
  t.active = (t.active + 1) % g.players.length;
  t.n++;
}

export function reduce(g, a) {
  if (!g || g.status !== 'playing') return g;
  const next = structuredClone(g);
  return step(next, a) ? next : g;
}

// Stored state is a trust boundary: check every field before playing it.
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const isBools = (a, len) => Array.isArray(a) && a.length === len && a.every(x => typeof x === 'boolean');
const unique = a => new Set(a).size === a.length;

// Each round holds a die for exactly those still rolling, and only while it is undecided.
const okRolls = (r, n) => Array.isArray(r) && r.length <= 100 && r.every((round, k) => {
  const who = rollers(r.slice(0, k), n);
  return who.length > 1 && Array.isArray(round) && round.length === n && round.every((d, i) => who.includes(i) ? isInt(d, 1, 6) : d === null);
});

// One lane of one sheet: marks in order (or each once, in an any-order lane), the lock exactly when its cell is
// marked and after enough crosses, free crosses among the marks.
function okLane(b, g, p, l) {
  const ln = b.lanes[l], m = p.marks[l], f = p.free[l], last = lastIndex(ln);
  if (!Array.isArray(m) || !m.every((i, k) => isInt(i, 0, last) && (ln.anyOrder || k === 0 || i > m[k - 1])) || !unique(m)) return false;
  const lockCell = ln.lock && m.includes(last);
  if (p.locks[l] !== lockCell || (lockCell && m.length < b.marksBeforeLast + 1) || (p.locks[l] && !g.closed[l])) return false;
  return Array.isArray(f) && unique(f) && f.every(i => m.includes(i));
}

export function validState(g) {
  try {
    if (!g || typeof g !== 'object' || g.v !== 1 || (g.mode !== 'physical' && g.mode !== 'digital')) return false;
    const listed = typeof g.board === 'string' && boardOf(g.board);
    // A code exactly on a shuffled board (a 'stars' game from before its stars moved has none: see boardFor).
    if (!listed || (g.code === undefined ? listed.shuffle === true : !listed.shuffle || !isCode(g.code))) return false;
    const b = boardFor(g);
    const L = b.lanes.length, stars = b.lanes.reduce((a, ln) => a + ln.stars.length, 0);
    if (!Number.isInteger(g.seed) || !Number.isInteger(g.rng) || !['playing', 'over'].includes(g.status)) return false;
    if (!Array.isArray(g.players) || g.players.length < 1 || g.players.length > MAX_ONLINE || !isBools(g.closed, L)) return false;
    if (g.closed.some((c, l) => c && !laneCloses(b.lanes[l]))) return false;
    const t = g.turn, n = g.players.length;
    if (g.first !== undefined && !isInt(g.first, 0, n - 1)) return false;
    if (g.rolls !== undefined && !(okRolls(g.rolls, n) && rollWinner(g.rolls, n) === (g.first ?? 0))) return false;
    for (const [k, p] of g.players.entries()) {
      if (!p || typeof p.name !== 'string' || p.name.length > 40 || !isInt(p.penalties, 0, b.maxPenalties)) return false;
      if (!Array.isArray(p.marks) || p.marks.length !== L || !isBools(p.locks, L) || !Array.isArray(p.free) || p.free.length !== L) return false;
      for (let l = 0; l < L; l++) if (!okLane(b, g, p, l)) return false;
      // Free crosses waiting: each from a lane with stars, no more than the board has stars, the oldest with a target.
      if (!Array.isArray(p.bonus) || p.bonus.length > stars || !p.bonus.every(l => isInt(l, 0, L - 1) && b.lanes[l].stars.length)) return false;
      if (p.bonus.length && !bonusTargets(g, k).length) return false;
    }
    if (g.mode === 'physical') return t === null && (g.status === 'playing' || !g.players.some(p => p.bonus.length));
    if (!t || !isInt(t.n, 1, 1e6) || !isInt(t.active, 0, n - 1)) return false;
    if (!['roll', 'choose', 'bonus', 'over'].includes(t.phase) || (t.phase === 'over') !== (g.status === 'over')) return false;
    // Free crosses wait only in the bonus phase, and the bonus phase lasts only while one waits.
    if ((t.phase === 'bonus') !== g.players.some(p => p.bonus.length)) return false;
    if (t.dice !== null) {
      const d = t.dice;
      if (!d || !Array.isArray(d.w) || d.w.length !== 2 || !d.w.every(x => isInt(x, 1, 6))) return false;
      if (!Array.isArray(d.c) || d.c.length !== L || !d.c.every((x, l) => x === null || (isInt(x, 1, 6) && takesColour(b.lanes[l])))) return false;
    } else if (t.phase === 'choose' || t.phase === 'bonus') return false;
    if (t.phase !== 'choose') return Array.isArray(t.picks) && !t.picks.length && Array.isArray(t.done) && !t.done.length;
    if (!isBools(t.done, n) || t.done.every(Boolean) || !Array.isArray(t.picks) || t.picks.length !== n) return false;
    for (let p = 0; p < n; p++) {
      const k = t.picks[p];
      // penalty may be missing in saves from before it existed; it reads as false
      if (!k || !(k.white === null || isLane(b, k.white)) || !(k.penalty === undefined || typeof k.penalty === 'boolean')) return false;
      if (Object.keys(k).some(x => !['white', 'colour', 'penalty'].includes(x)) || (k.penalty && (p !== t.active || k.white !== null || k.colour !== null))) return false;
      if (t.done[p] && !canEnd(g, p)) return false;
      if (k.colour !== null && (p !== t.active || !k.colour || !isLane(b, k.colour.lane) || ![0, 1].includes(k.colour.die))) return false;
      if (!applyPicks(b, g.players[p], g.closed, t.dice, k)) return false;
    }
    return true;
  } catch {
    return false;
  }
}
