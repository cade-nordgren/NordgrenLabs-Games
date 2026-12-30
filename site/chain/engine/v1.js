// Chain sheet V1, "Original": blue rises, green matches the box, yellow triples, red any number to 30 or less.
// From the prototype (artifacts/chain/index.html), every rule pending the owner's ruling. Writing a box (mark) changes
// the sheet in place and returns the free marks it earned, in order; the game (core.js) copies sheets before marking.
import { BLUE_N, BLUE_BONUS, BLUE_PTS, YROWS, yellowTargets, yellowFree, yellowScore, nums, okYellow, okPen } from './shared.js';

export const id = 1, name = 'Original';
export const RED_N = 6, RED_CAP = 30;
export const GREEN = [3, 8, 5, 10, 6, 2, 4, 11, 7];
export const RED_BONUS = { 2: 'b', 4: 'g', 6: 'y' }; // owner, 2026-12-30: blue, then green, then yellow
// Green lines: rows give a free yellow, columns a free red.
export const LINES = [[0, 1, 2, 'y'], [3, 4, 5, 'y'], [6, 7, 8, 'y'], [0, 3, 6, 'r'], [1, 4, 7, 'r'], [2, 5, 8, 'r']];

export const newSheet = () => ({ b: [], g: Array(9).fill(false), y: Array.from({ length: YROWS }, () => []), r: [], pen: 0 });
export const full = (s, L) => L.slice(0, 3).every(j => s.g[j]);

export function targets(s, v) {
  const t = [];
  if (s.b.length < BLUE_N && (!s.b.length || v > s.b.at(-1))) t.push('b');
  GREEN.forEach((n, i) => { if (!s.g[i] && n === v) t.push('g' + i); });
  t.push(...yellowTargets(s, v));
  if (s.r.length < RED_N) t.push('r');
  return t;
}
export function freeTargets(s, k) {
  if (k === 'g') return s.g.flatMap((m, i) => m ? [] : [{ t: 'g' + i, v: GREEN[i] }]);
  if (k === 'y') return yellowFree(s);
  if (k === 'b') { const v = (s.b.at(-1) ?? 0) + 1; return s.b.length < BLUE_N && v <= 12 ? [{ t: 'b', v }] : []; }
  return s.r.length < RED_N ? [{ t: 'r', v: 0 }] : [];
}
export function mark(s, t, v) {
  const z = t[0], i = +t.slice(1), out = [];
  if (z === 'b') { s.b.push(v); if (BLUE_BONUS[s.b.length]) out.push(BLUE_BONUS[s.b.length]); }
  if (z === 'g') { s.g[i] = true; for (const L of LINES) if (L.includes(i) && full(s, L)) out.push(L[3]); }
  if (z === 'y') { s.y[i].push(v); if (s.y[i].length === 3) out.push('b'); }
  if (z === 'r') { s.r.push(v); if (RED_BONUS[s.r.length]) out.push(RED_BONUS[s.r.length]); }
  return out;
}
export function score(s) {
  const blue = BLUE_PTS[s.b.length];
  const green = LINES.filter(L => full(s, L)).length * 5;
  const yellow = yellowScore(s);
  const sum = s.r.reduce((a, v) => a + v, 0), red = sum <= RED_CAP ? sum : 0, pen = s.pen * 3;
  return { blue, green, yellow, red, sum, pen, total: blue + green + yellow + red - pen };
}
export const okSheet = s => !!s && nums(s.b, BLUE_N) && s.b.every((v, k) => !k || v > s.b[k - 1])
  && Array.isArray(s.g) && s.g.length === 9 && s.g.every(m => typeof m === 'boolean')
  && okYellow(s.y) && nums(s.r, RED_N, 0) && okPen(s);
