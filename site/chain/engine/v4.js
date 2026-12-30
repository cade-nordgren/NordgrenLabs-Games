// Chain sheet V4, "Gaps": blue 4 or more apart, green low, middle and high bands, yellow triples, red two hands to 15.
// From the prototype (artifacts/chain/v4/index.html), every rule pending the owner's ruling.
import { BLUE_N, BLUE_BONUS, BLUE_PTS, YROWS, yellowTargets, yellowFree, yellowScore, nums, okYellow, okPen } from './shared.js';

export const id = 4, name = 'Gaps';
export const GAP = 4, HAND_N = 5, GOAL = 15, KEEP = 11;
// Green bands: the range each takes, and the free mark a full band gives.
export const BANDS = [{ lo: 1, hi: 4, bonus: 'y' }, { lo: 5, hi: 8, bonus: 'r' }, { lo: 9, hi: 12, bonus: 'y' }];

export const newSheet = () => ({ b: [], g: [[], [], []], y: Array.from({ length: YROWS }, () => []), r: [[], []], pen: 0 });
export const bandOf = v => BANDS.findIndex(b => v >= b.lo && v <= b.hi);
export const total = h => h.reduce((a, v) => a + v, 0);
export const open = h => total(h) < GOAL && h.length < HAND_N; // a hand closes at 15 or more, or when its 5 boxes are full
export const handPts = h => { const t = total(h); return t >= KEEP && t <= GOAL ? t : 0; };

export function targets(s, v) {
  const t = [];
  if (s.b.length < BLUE_N && (!s.b.length || Math.abs(v - s.b.at(-1)) >= GAP)) t.push('b');
  const g = bandOf(v); if (g >= 0 && s.g[g].length < 3) t.push('g' + g);
  t.push(...yellowTargets(s, v));
  s.r.forEach((h, i) => { if (open(h)) t.push('r' + i); });
  return t;
}
export function freeTargets(s, k) {
  if (k === 'g') return s.g.flatMap((b, i) => b.length < 3 ? [{ t: 'g' + i, v: BANDS[i].lo }] : []);
  if (k === 'y') return yellowFree(s);
  if (k === 'b') { const l = s.b.at(-1); return s.b.length < BLUE_N ? [{ t: 'b', v: l == null || l > GAP ? 1 : l + GAP }] : []; } // lowest number at least GAP from the last
  return s.r.flatMap((h, i) => open(h) ? [{ t: 'r' + i, v: 1 }] : []);
}
export function mark(s, t, v) {
  const z = t[0], i = +t.slice(1), out = [];
  if (z === 'b') { s.b.push(v); if (BLUE_BONUS[s.b.length]) out.push(BLUE_BONUS[s.b.length]); }
  if (z === 'g') { s.g[i].push(v); if (s.g[i].length === 3) out.push(BANDS[i].bonus); }
  if (z === 'y') { s.y[i].push(v); if (s.y[i].length === 3) out.push('b'); }
  if (z === 'r') { const h = s.r[i]; h.push(v); if (h.length === 2) out.push('b'); if (total(h) === GOAL) out.push('g'); }
  return out;
}
export function score(s) {
  const blue = BLUE_PTS[s.b.length];
  const green = s.g.reduce((a, b) => a + b.length + (b.length === 3 ? 4 : 0), 0);
  const yellow = yellowScore(s);
  const red = s.r.reduce((a, h) => a + handPts(h), 0), pen = s.pen * 3;
  return { blue, green, yellow, red, pen, total: blue + green + yellow + red - pen };
}
export const okSheet = s => !!s && nums(s.b, BLUE_N) && s.b.every((v, k) => !k || Math.abs(v - s.b[k - 1]) >= GAP)
  && Array.isArray(s.g) && s.g.length === 3 && s.g.every((b, i) => nums(b, 3, BANDS[i].lo, BANDS[i].hi))
  && okYellow(s.y) && Array.isArray(s.r) && s.r.length === 2 && s.r.every(h => nums(h, HAND_N) && total(h.slice(0, -1)) < GOAL) && okPen(s);
