// Chain sheet: the game that every version shares, a plain module for the page (index.html) and the Worker
// (server/chain.js). No DOM here. Rules from the prototype (artifacts/chain), all pending the owner's ruling
// (docs/plans/chain-spec-owner-2026-12-29.md); each version's zones are in v1.js .. v5.js.
//
// Each roll: the roller rolls three dice. A number is one die or two dice added. Everyone marks their own sheet at the
// same time: the roller up to two numbers from different dice, everyone else one. A box with a colored dot gives a free
// mark that must be placed (or skipped) on that player's own sheet before they tap Done; free marks chain. A roller who
// writes nothing takes a cross, minus 3. When everyone is done the next player in seat order rolls. A fixed number of
// rolls (about 16, everyone the same), then the highest total wins; a tie is shared.
import * as V1 from './v1.js';
import * as V2 from './v2.js';
import * as V3 from './v3.js';
import * as V4 from './v4.js';
import * as V5 from './v5.js';

export const VERSIONS = { 1: V1, 2: V2, 3: V3, 4: V4, 5: V5 };
export const MAX = 5, KINDS = ['b', 'g', 'y', 'r'];
export const ZONE = { b: 'blue', g: 'green', y: 'yellow', r: 'red' };
export const rulesOf = g => VERSIONS[g.version];
export const rollsFor = p => p * Math.round(16 / p); // everyone rolls equally, about 16 rolls

// The numbers on offer from dice d, leaving out dice already used. Equal dice give the same choice once.
export function picks(d, used = []) {
  const free = [0, 1, 2].filter(i => !used.includes(i)), out = [], seen = new Set();
  const add = ix => { const k = ix.map(i => d[i]).sort().join('+'); if (!seen.has(k)) { seen.add(k); out.push({ v: ix.reduce((a, i) => a + d[i], 0), dice: ix, k }); } };
  for (const i of free) add([i]);
  for (const i of free) for (const j of free) if (i < j) add([i, j]);
  return out;
}

// phase: 'roll' (the roller rolls), 'mark' (everyone marks, then taps Done), 'over'.
// n counts rolls begun (a quiet roller's skipped turn counts as one); the game ends when n reaches rolls.
// In 'mark', turns[p] is { used: dice used, left: numbers still allowed, queue: free marks to place, done } and
// before[p] is the sheet as it was at the roll, for Undo. first and firstRolls: the roll for first player, kept to show it.
export const newGame = ({ version, names, first = 0, firstRolls = [] }) => ({
  v: 1, version, names, first, firstRolls, rolls: rollsFor(names.length), n: 0, roller: first, phase: 'roll',
  dice: null, sheets: names.map(() => VERSIONS[version].newSheet()), turns: null, before: null, last: null,
});

const fresh = (g, p) => ({ used: [], left: p === g.roller ? 2 : 1, queue: [], done: false });
export const mayMark = (g, p) => g.phase === 'mark' && Number.isInteger(p) && p >= 0 && p < g.names.length && !g.turns[p].done;
// Free marks with nowhere to go are lost, and the next one comes up.
function dropDead(g, p) {
  const t = g.turns[p], R = rulesOf(g);
  while (t.queue.length && !R.freeTargets(g.sheets[p], t.queue[0]).length) t.queue.shift();
}

// The changes below return the same object when the move is not legal now.
export function roll(g, dice) {
  if (g.phase !== 'roll' || !Array.isArray(dice) || dice.length !== 3 || !dice.every(d => Number.isInteger(d) && d >= 1 && d <= 6)) return g;
  g = structuredClone(g);
  Object.assign(g, { phase: 'mark', dice: dice.slice(), last: null });
  g.n++;
  g.turns = g.names.map((_, p) => fresh(g, p));
  g.before = structuredClone(g.sheets);
  return g;
}
// Player p writes the number made by dice ix (one die, or two different ones) in box t.
export function write(g, p, ix, t) {
  if (!mayMark(g, p)) return g;
  const tn = g.turns[p];
  if (tn.queue.length || tn.left < 1 || !Array.isArray(ix) || ix.length < 1 || ix.length > 2 || new Set(ix).size !== ix.length
    || !ix.every(i => Number.isInteger(i) && i >= 0 && i <= 2 && !tn.used.includes(i))) return g;
  const v = ix.reduce((a, i) => a + g.dice[i], 0);
  if (typeof t !== 'string' || !rulesOf(g).targets(g.sheets[p], v).includes(t)) return g;
  g = structuredClone(g);
  const T = g.turns[p];
  T.used.push(...ix); T.left--;
  T.queue.push(...rulesOf(g).mark(g.sheets[p], t, v));
  dropDead(g, p);
  return g;
}
// Player p places the free mark at the head of their queue in box t.
export function free(g, p, t) {
  if (!mayMark(g, p) || !g.turns[p].queue.length) return g;
  const f = rulesOf(g).freeTargets(g.sheets[p], g.turns[p].queue[0]).find(x => x.t === t);
  if (!f) return g;
  g = structuredClone(g);
  const T = g.turns[p];
  T.queue.shift();
  T.queue.push(...rulesOf(g).mark(g.sheets[p], f.t, f.v));
  dropDead(g, p);
  return g;
}
export function skipFree(g, p) {
  if (!mayMark(g, p) || !g.turns[p].queue.length) return g;
  g = structuredClone(g);
  g.turns[p].queue.shift();
  dropDead(g, p);
  return g;
}
// Takes back everything p marked on this roll (before Done).
export function undo(g, p) {
  if (!mayMark(g, p)) return g;
  const t = g.turns[p];
  if (!t.used.length && !t.queue.length) return g;
  g = structuredClone(g);
  g.sheets[p] = structuredClone(g.before[p]);
  g.turns[p] = fresh(g, p);
  return g;
}
export const canUndo = (g, p) => mayMark(g, p) && (g.turns[p].used.length > 0 || g.turns[p].queue.length > 0);
// p is finished with this roll. A roller who wrote nothing takes a cross.
export function done(g, p) {
  if (!mayMark(g, p) || g.turns[p].queue.length) return g;
  g = structuredClone(g);
  if (p === g.roller && g.turns[p].left === 2) g.sheets[p].pen++;
  g.turns[p].done = true;
  if (g.turns.every(t => t.done)) next(g, { k: 'roll', n: g.n });
  return g;
}
// A quiet phone (online): the roller's turn passes with no roll and no cross, or another player is done for this roll
// (keeping what they marked; free marks still waiting are lost).
export function skip(g, p) {
  if (g.phase === 'roll' && p === g.roller) {
    g = structuredClone(g);
    g.n++;
    next(g, { k: 'skip', n: g.n, p });
    return g;
  }
  if (!mayMark(g, p)) return g;
  g = structuredClone(g);
  Object.assign(g.turns[p], { queue: [], done: true });
  if (g.turns.every(t => t.done)) next(g, { k: 'roll', n: g.n });
  return g;
}
function next(g, last) {
  Object.assign(g, { last, dice: null, turns: null, before: null });
  if (g.n >= g.rolls) { g.phase = 'over'; return; }
  g.phase = 'roll';
  g.roller = (g.roller + 1) % g.names.length;
}

export const totals = g => g.sheets.map(s => rulesOf(g).score(s).total);
// Who is ahead now: the highest total, ties share it.
export function winners(g) {
  const t = totals(g), best = Math.max(...t);
  return t.flatMap((x, p) => x === best ? [p] : []);
}
// Nothing in Chain sheet is secret: every phone gets the whole game. Kept so the shape matches the other games.
export const viewFor = g => g;

// A stored or received game is outside data: check its shape and that every sheet keeps its version's rules.
export function checkState(g) {
  const int = (v, lo, hi = Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v >= lo && v <= hi;
  const N = g?.names?.length, R = VERSIONS[g?.version];
  if (!g || g.v !== 1 || !R || !int(N, 1, MAX) || !g.names.every(x => typeof x === 'string' && x.length <= 40)) return false;
  if (!int(g.first, 0, N - 1) || !Array.isArray(g.firstRolls) || g.firstRolls.length > 100 || g.rolls !== rollsFor(N) || !int(g.n, 0, g.rolls)) return false;
  if (!Array.isArray(g.sheets) || g.sheets.length !== N || !g.sheets.every(s => R.okSheet(s) && s.pen <= g.n)) return false;
  if (!['roll', 'mark', 'over'].includes(g.phase) || !int(g.roller, 0, N - 1)) return false;
  if (g.phase !== 'over' && g.roller !== (g.first + g.n - (g.phase === 'mark' ? 1 : 0)) % N) return false;
  if (g.phase === 'over' ? g.n !== g.rolls : g.phase === 'roll' ? g.n >= g.rolls : g.n < 1) return false;
  if (g.phase === 'mark') {
    if (!Array.isArray(g.dice) || g.dice.length !== 3 || !g.dice.every(d => int(d, 1, 6))) return false;
    if (!Array.isArray(g.before) || g.before.length !== N || !g.before.every(s => R.okSheet(s))) return false;
    if (!Array.isArray(g.turns) || g.turns.length !== N || g.turns.every(t => t?.done)) return false;
    const okTurn = (t, p) => !!t && typeof t.done === 'boolean' && int(t.left, 0, p === g.roller ? 2 : 1)
      && Array.isArray(t.used) && t.used.length <= 3 && new Set(t.used).size === t.used.length && t.used.every(i => int(i, 0, 2))
      && Array.isArray(t.queue) && t.queue.length <= 40 && t.queue.every(k => KINDS.includes(k)) && !(t.done && t.queue.length);
    if (!g.turns.every(okTurn)) return false;
  } else if (g.dice !== null || g.turns !== null || g.before !== null) return false;
  const L = g.last;
  return L === null || (!!L && ['roll', 'skip'].includes(L.k) && int(L.n, 1, g.rolls));
}
