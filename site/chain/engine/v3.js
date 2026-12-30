// Chain sheet V3, "Weave": blue alternates odd and even with no repeats, green takes multiples of 4 to 9, yellow
// triples, red stays within 1 of the last. From the prototype (artifacts/chain/v3/index.html), pending the owner's ruling.
import { BLUE_N, BLUE_BONUS, BLUE_PTS, YROWS, yellowTargets, yellowFree, yellowScore, nums, okYellow, okPen } from './shared.js';

export const id = 3, name = 'Weave';
export const RED_N = 6, MAXN = 12, REACH = 1;
export const GREEN = [4, 5, 6, 7, 8, 9]; // each box takes a multiple of its label
export const RED_BONUS = { 3: 'b', 6: 'g' };
export const GREEN_BONUS = { 5: 'y', 7: 'r', 9: 'y' }; // by the box's label
export const RED_PTS = [0, 1, 3, 6, 10, 15, 21];
export const GREEN_EACH = 3, GREEN_ALL = 5;

export const newSheet = () => ({ b: [], g: Array(GREEN.length).fill(0), y: Array.from({ length: YROWS }, () => []), r: [], pen: 0 });
// The parity the next blue number needs: true odd, false even, null on an empty row (either).
export const needOdd = s => s.b.length ? s.b.at(-1) % 2 === 0 : null;

export function targets(s, v) {
  const t = [];
  if (s.b.length < BLUE_N && !s.b.includes(v) && (!s.b.length || needOdd(s) === (v % 2 === 1))) t.push('b');
  GREEN.forEach((n, i) => { if (!s.g[i] && v % n === 0) t.push('g' + i); });
  t.push(...yellowTargets(s, v));
  if (s.r.length < RED_N && (!s.r.length || Math.abs(v - s.r.at(-1)) <= REACH)) t.push('r');
  return t;
}
export function freeTargets(s, k) {
  if (k === 'g') return s.g.flatMap((m, i) => m ? [] : [{ t: 'g' + i, v: GREEN[i] }]);
  if (k === 'y') return yellowFree(s);
  if (k === 'b') {
    if (s.b.length >= BLUE_N) return [];
    for (let v = needOdd(s) === false ? 2 : 1; v <= MAXN; v += 2) if (!s.b.includes(v)) return [{ t: 'b', v }];
    return [];
  }
  return s.r.length < RED_N ? [{ t: 'r', v: s.r.at(-1) ?? 6 }] : [];
}
export function mark(s, t, v) {
  const z = t[0], i = +t.slice(1), out = [];
  if (z === 'b') { s.b.push(v); if (BLUE_BONUS[s.b.length]) out.push(BLUE_BONUS[s.b.length]); }
  if (z === 'g') { s.g[i] = v; if (GREEN_BONUS[GREEN[i]]) out.push(GREEN_BONUS[GREEN[i]]); }
  if (z === 'y') { s.y[i].push(v); if (s.y[i].length === 3) out.push('b'); }
  if (z === 'r') { s.r.push(v); if (RED_BONUS[s.r.length]) out.push(RED_BONUS[s.r.length]); }
  return out;
}
export function score(s) {
  const blue = BLUE_PTS[s.b.length];
  const filled = s.g.filter(Boolean).length, green = filled * GREEN_EACH + (filled === GREEN.length ? GREEN_ALL : 0);
  const yellow = yellowScore(s);
  const red = RED_PTS[s.r.length], pen = s.pen * 3;
  return { blue, green, yellow, red, pen, total: blue + green + yellow + red - pen };
}
export const okSheet = s => !!s && nums(s.b, BLUE_N) && new Set(s.b).size === s.b.length && s.b.every((v, k) => !k || v % 2 !== s.b[k - 1] % 2)
  && Array.isArray(s.g) && s.g.length === GREEN.length && s.g.every((v, i) => v === 0 || (nums([v], 1) && v % GREEN[i] === 0))
  && okYellow(s.y) && nums(s.r, RED_N) && s.r.every((v, k) => !k || Math.abs(v - s.r[k - 1]) <= REACH) && okPen(s);
