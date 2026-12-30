// Chain sheet V2, "Zigzag": blue goes up then down, green pairs make 13, yellow triples, red pots hit 8, 12 and 16.
// From the prototype (artifacts/chain/v2/index.html), every rule pending the owner's ruling.
import { BLUE_N, BLUE_BONUS, BLUE_PTS, YROWS, yellowTargets, yellowFree, yellowScore, nums, okYellow, okPen } from './shared.js';

export const id = 2, name = 'Zigzag';
export const PAIRS = 5, SUM = 13, POTS = [8, 12, 16], POT_LEN = 4;
export const PAIR_BONUS = ['y', 'r', 'y', 'r', 'y'], POT_BONUS = ['b', 'b', 'g'];

export const newSheet = () => ({ b: [], g: Array.from({ length: PAIRS }, () => []), y: Array.from({ length: YROWS }, () => []), r: POTS.map(() => []), pen: 0 });
// Blue: which way the next box must go: 0 any, 1 higher, -1 lower, null full.
export const zig = s => s.b.length >= BLUE_N ? null : s.b.length === 0 ? 0 : s.b.length % 2 ? 1 : -1;
// A pot's state: its total, whether it still takes numbers, whether it hit its target.
export const pot = (s, i) => { const sum = s.r[i].reduce((a, v) => a + v, 0), hit = sum === POTS[i]; return { sum, hit, open: !hit && sum < POTS[i] && s.r[i].length < POT_LEN }; };

export function targets(s, v) {
  const t = [], d = zig(s);
  if (d !== null && (d === 0 || (d > 0 ? v > s.b.at(-1) : v < s.b.at(-1)))) t.push('b');
  s.g.forEach((p, i) => { if (p.length === 0 || (p.length === 1 && v === SUM - p[0])) t.push('g' + i); });
  t.push(...yellowTargets(s, v));
  POTS.forEach((_, i) => { if (pot(s, i).open) t.push('r' + i); });
  return t;
}
export function freeTargets(s, k) {
  if (k === 'g') return s.g.flatMap((p, i) => p.length === 1 ? [{ t: 'g' + i, v: SUM - p[0] }] : []);
  if (k === 'y') return yellowFree(s);
  if (k === 'b') { const d = zig(s); if (d === null) return []; const v = d === 0 ? 7 : s.b.at(-1) + d; return v >= 1 && v <= 12 ? [{ t: 'b', v }] : []; }
  return POTS.flatMap((_, i) => pot(s, i).open ? [{ t: 'r' + i, v: 1 }] : []);
}
export function mark(s, t, v) {
  const z = t[0], i = +t.slice(1), out = [];
  if (z === 'b') { s.b.push(v); if (BLUE_BONUS[s.b.length]) out.push(BLUE_BONUS[s.b.length]); }
  if (z === 'g') { s.g[i].push(v); if (s.g[i].length === 2) out.push(PAIR_BONUS[i]); }
  if (z === 'y') { s.y[i].push(v); if (s.y[i].length === 3) out.push('b'); }
  if (z === 'r') { s.r[i].push(v); if (pot(s, i).hit) out.push(POT_BONUS[i]); }
  return out;
}
export function score(s) {
  const blue = BLUE_PTS[s.b.length];
  const green = s.g.filter(p => p.length === 2).length * 4;
  const yellow = yellowScore(s);
  const red = POTS.reduce((a, tg, i) => a + (pot(s, i).hit ? tg : 0), 0), pen = s.pen * 3;
  return { blue, green, yellow, red, pen, total: blue + green + yellow + red - pen };
}
const zigOk = b => b.every((v, k) => !k || (k % 2 ? v > b[k - 1] : v < b[k - 1]));
// A pot took each number while it was open: everything before its last number was still short of the target.
const potOk = (p, tg) => nums(p, POT_LEN) && p.slice(0, -1).reduce((a, v) => a + v, 0) < tg;
export const okSheet = s => !!s && nums(s.b, BLUE_N) && zigOk(s.b)
  && Array.isArray(s.g) && s.g.length === PAIRS && s.g.every(p => nums(p, 2) && (p.length < 2 || p[0] + p[1] === SUM))
  && okYellow(s.y) && Array.isArray(s.r) && s.r.length === POTS.length && s.r.every((p, i) => potOk(p, POTS[i])) && okPen(s);
