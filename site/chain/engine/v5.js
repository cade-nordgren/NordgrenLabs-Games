// Chain sheet V5, "Remix": blue alternates odd and even with no repeats, green bands, yellow triples, red pots hit
// 8, 12 and 16. From the prototype (artifacts/chain/v5/index.html), every rule pending the owner's ruling.
import { BLUE_N, BLUE_BONUS, BLUE_PTS, YROWS, yellowTargets, yellowFree, yellowScore, nums, okYellow, okPen } from './shared.js';

export const id = 5, name = 'Remix';
export const MAXN = 12;
// Green bands: Low, Middle, High. A full band gives a free mark.
export const BANDS = [[1, 4], [5, 8], [9, 12]], BAND_BONUS = ['y', 'r', 'y'], BAND_N = 3;
// Red pots: target, up to four numbers. Hitting the target gives a free mark.
export const POTS = [8, 12, 16], POT_N = 4, POT_BONUS = ['b', 'b', 'g'];

export const newSheet = () => ({ b: [], g: [[], [], []], y: Array.from({ length: YROWS }, () => []), r: [[], [], []], pen: 0 });
export const band = v => BANDS.findIndex(([lo, hi]) => v >= lo && v <= hi);
export const potSum = p => p.reduce((a, v) => a + v, 0);
// open until it hits the target exactly, goes over (bust), or holds four numbers still under (dead)
export const potState = (p, i) => { const n = potSum(p); return n === POTS[i] ? 'hit' : n > POTS[i] ? 'bust' : p.length >= POT_N ? 'dead' : 'open'; };
// The number a free blue mark writes: lowest unused of the parity needed next (a 1 on an empty row); 0 if none.
export function nextBlue(s) {
  const n = s.b.length; if (n >= BLUE_N) return 0;
  for (let v = !n || s.b[n - 1] % 2 === 0 ? 1 : 2; v <= MAXN; v += 2) if (!s.b.includes(v)) return v;
  return 0;
}

export function targets(s, v) {
  const t = [], n = s.b.length, g = band(v);
  if (n < BLUE_N && !s.b.includes(v) && (!n || v % 2 !== s.b[n - 1] % 2)) t.push('b');
  if (g >= 0 && s.g[g].length < BAND_N) t.push('g' + g);
  t.push(...yellowTargets(s, v));
  s.r.forEach((p, i) => { if (potState(p, i) === 'open') t.push('r' + i); });
  return t;
}
// A free green writes 0: a mark, no number.
export function freeTargets(s, k) {
  if (k === 'g') return s.g.flatMap((p, i) => p.length < BAND_N ? [{ t: 'g' + i, v: 0 }] : []);
  if (k === 'y') return yellowFree(s);
  if (k === 'b') { const v = nextBlue(s); return v ? [{ t: 'b', v }] : []; }
  return s.r.flatMap((p, i) => potState(p, i) === 'open' ? [{ t: 'r' + i, v: 1 }] : []);
}
export function mark(s, t, v) {
  const z = t[0], i = +t.slice(1), out = [];
  if (z === 'b') { s.b.push(v); if (BLUE_BONUS[s.b.length]) out.push(BLUE_BONUS[s.b.length]); }
  if (z === 'g') { s.g[i].push(v); if (s.g[i].length === BAND_N) out.push(BAND_BONUS[i]); }
  if (z === 'y') { s.y[i].push(v); if (s.y[i].length === 3) out.push('b'); }
  if (z === 'r') { s.r[i].push(v); if (potState(s.r[i], i) === 'hit') out.push(POT_BONUS[i]); }
  return out;
}
export function score(s) {
  const blue = BLUE_PTS[s.b.length];
  const green = s.g.reduce((a, p) => a + p.length + (p.length === BAND_N ? 4 : 0), 0);
  const yellow = yellowScore(s);
  const red = s.r.reduce((a, p, i) => a + (potState(p, i) === 'hit' ? POTS[i] : 0), 0), pen = s.pen * 3;
  return { blue, green, yellow, red, pen, total: blue + green + yellow + red - pen };
}
export const okSheet = s => !!s && nums(s.b, BLUE_N) && new Set(s.b).size === s.b.length && s.b.every((v, k) => !k || v % 2 !== s.b[k - 1] % 2)
  && Array.isArray(s.g) && s.g.length === 3 && s.g.every((p, i) => nums(p, BAND_N, 0) && p.every(v => v === 0 || band(v) === i))
  && okYellow(s.y) && Array.isArray(s.r) && s.r.length === 3 && s.r.every((p, i) => nums(p, POT_N) && potSum(p.slice(0, -1)) < POTS[i]) && okPen(s);
