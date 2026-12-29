// Triad's rules as a plain module, shared by the page (index.html) and the Worker (server/triad.js). No DOM here.
// Rules approved by the owner on 2026-12-29 (docs/plans/triad-spec-owner-2026-12-29.md).
// Three dice, red, blue and green. The roller picks which to roll, may roll the same dice once more, then writes the
// total in a row of a rolled colour or takes a misthrow. Then each other player writes it in such a row or passes.
// Rows rise left to right (gaps allowed); no number twice in one of the sheet's eleven columns.

export const COLORS = ['red', 'blue', 'green'];
export const START = { red: 2, blue: 1, green: 3 }; // the sheet column of each nine-box row's first box
export const LEN = 9, STARS = [3, 5, 7, 9], MISS = 5, MAX_MISS = 4, MAX_ONLINE = 5;

export const newSheet = () => ({ red: Array(LEN).fill(null), blue: Array(LEN).fill(null), green: Array(LEN).fill(null), miss: 0 });
export const at = (sheet, color, col) => { const i = col - START[color]; return i >= 0 && i < LEN ? sheet[color][i] : undefined; };

export function fits(sheet, color, i, v) {
  const row = sheet[color];
  if (!Number.isInteger(i) || i < 0 || i >= LEN || row[i] !== null) return false;
  for (let j = 0; j < LEN; j++) if (row[j] !== null && (j < i ? row[j] >= v : j > i && row[j] <= v)) return false;
  const col = START[color] + i;
  return COLORS.every(c => c === color || at(sheet, c, col) !== v);
}
export const fitsAny = (sheet, colors, v) => colors.some(c => sheet[c].some((_, i) => fits(sheet, c, i, v)));
export const fullRows = sheet => COLORS.filter(c => sheet[c].every(x => x !== null)).length;

export function score(sheet) {
  const rows = {};
  for (const c of COLORS) {
    const vals = sheet[c].filter(x => x !== null);
    rows[c] = vals.length === LEN ? vals.at(-1) : vals.length;
  }
  let stars = 0;
  for (const col of STARS) {
    const vs = COLORS.map(c => at(sheet, c, col));
    if (vs.every(x => x !== null && x !== undefined)) stars += Math.max(...vs);
  }
  return { ...rows, stars, total: rows.red + rows.blue + rows.green + stars - MISS * sheet.miss };
}
const ends = sheets => sheets.some(s => fullRows(s) >= 2 || s.miss >= MAX_MISS);

// The colours rolled, and their total. dice is [red, blue, green], null for a die not rolled.
export const rolled = g => COLORS.filter((_, k) => g.dice?.[k] != null);
export const total = g => (g.dice || []).reduce((a, d) => a + (d || 0), 0);

// phase: 'roll' (the roller picks dice), 'rolled' (the roller writes, misses or rolls again), 'others' (everyone else
// writes or passes, in any order), 'over'. done[p]: p has written or passed on this roll. n counts every roll.
// first: who won the roll for first player; firstRolls: that roll's rounds, kept only to show them.
export const newGame = ({ names, first = 0, firstRolls = [] }) => ({
  v: 1, names, first, firstRolls, sheets: names.map(newSheet), roller: first, phase: 'roll', dice: null, rerolled: false,
  done: names.map(() => false), n: 0, round: 1, last: null,
});

// The changes below return the same object when the move is not legal now.
export function roll(g, picked, vals) {
  if (g.phase !== 'roll' || !Array.isArray(picked) || picked.length !== 3 || !picked.some(Boolean)) return g;
  g = structuredClone(g);
  Object.assign(g, { phase: 'rolled', dice: picked.map((p, k) => p ? vals[k] : null), rerolled: false, done: g.names.map(() => false), last: null });
  g.n++;
  return g;
}
export function reroll(g, vals) {
  if (g.phase !== 'rolled' || g.rerolled) return g;
  g = structuredClone(g);
  g.dice = g.dice.map((d, k) => d === null ? null : vals[k]);
  g.rerolled = true;
  g.n++;
  return g;
}
// Player p writes this roll's total in box i of a rolled colour's row.
export function write(g, p, color, i) {
  if (!mayAct(g, p) || !rolled(g).includes(color) || !fits(g.sheets[p], color, i, total(g))) return g;
  g = structuredClone(g);
  g.sheets[p][color][i] = total(g);
  return acted(g, p);
}
// The roller's misthrow; any other player's pass.
export function miss(g) {
  if (g.phase !== 'rolled') return g;
  g = structuredClone(g);
  g.sheets[g.roller].miss++;
  return acted(g, g.roller);
}
export function pass(g, p) {
  if (g.phase !== 'others' || !mayAct(g, p)) return g;
  return acted(structuredClone(g), p);
}
// A quiet phone (online): the roller's turn passes with no roll and no misthrow, or another player passes.
export function skip(g, p) {
  if (g.phase === 'others') return pass(g, p);
  if ((g.phase !== 'roll' && g.phase !== 'rolled') || p !== g.roller) return g;
  g = structuredClone(g);
  g.done = g.names.map(() => true);
  next(g, { k: 'skip', p });
  return g;
}
export const mayAct = (g, p) => Number.isInteger(p) && p >= 0 && p < g.names.length && !g.done[p]
  && (g.phase === 'rolled' ? p === g.roller : g.phase === 'others' && p !== g.roller);

function acted(g, p) {
  g.done[p] = true;
  if (g.phase === 'rolled') g.phase = 'others';
  if (g.done.every(Boolean)) next(g, { k: 'roll', p: g.roller, total: total(g) });
  return g;
}
function next(g, last) {
  g.last = last;
  if (ends(g.sheets)) { Object.assign(g, { phase: 'over', dice: null }); return; }
  g.roller = (g.roller + 1) % g.names.length;
  if (g.roller === g.first) g.round++;
  Object.assign(g, { phase: 'roll', dice: null, rerolled: false, done: g.names.map(() => false) });
}

// Who is ahead now: the highest total, ties share it.
export function winners(g) {
  const t = g.sheets.map(s => score(s).total), best = Math.max(...t);
  return t.flatMap((x, p) => x === best ? [p] : []);
}

// A stored or received game is outside data: check its shape and that every sheet keeps the rules.
export function validState(g) {
  const int = (v, lo, hi = Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v >= lo && v <= hi;
  const n = g?.names?.length;
  if (!g || g.v !== 1 || !int(n, 2, 8) || !g.names.every(x => typeof x === 'string' && x.length <= 40)) return false;
  if (!int(g.first, 0, n - 1) || !Array.isArray(g.firstRolls) || !int(g.roller, 0, n - 1) || !int(g.n, 0) || !int(g.round, 1)) return false;
  if (!Array.isArray(g.sheets) || g.sheets.length !== n || !g.sheets.every(okSheet)) return false;
  if (!Array.isArray(g.done) || g.done.length !== n || !g.done.every(x => typeof x === 'boolean') || typeof g.rerolled !== 'boolean') return false;
  if (!['roll', 'rolled', 'others', 'over'].includes(g.phase)) return false;
  const live = g.phase === 'rolled' || g.phase === 'others';
  if (live ? !(Array.isArray(g.dice) && g.dice.length === 3 && g.dice.every(d => d === null || int(d, 1, 6)) && g.dice.some(d => d !== null)) : g.dice !== null) return false;
  if (g.phase === 'roll' && g.done.some(Boolean)) return false;
  if (g.phase === 'rolled' && g.done.some(Boolean)) return false;
  if (g.phase === 'others' && (!g.done[g.roller] || g.done.every(Boolean))) return false;
  if (g.phase === 'over' ? !ends(g.sheets) : g.phase === 'roll' && ends(g.sheets)) return false; // mid-roll it may already end
  const L = g.last;
  return L === null || (!!L && ['roll', 'skip'].includes(L.k) && int(L.p, 0, n - 1));
}
function okSheet(s) {
  if (!s || !Number.isInteger(s.miss) || s.miss < 0 || s.miss > MAX_MISS) return false;
  for (const c of COLORS) {
    const row = s[c];
    if (!Array.isArray(row) || row.length !== LEN || !row.every(x => x === null || (Number.isInteger(x) && x >= 1 && x <= 18))) return false;
    const vals = row.filter(x => x !== null);
    if (vals.some((x, k) => k && x <= vals[k - 1])) return false;
  }
  for (let col = 1; col <= 11; col++) {
    const vs = COLORS.map(c => at(s, c, col)).filter(x => x !== null && x !== undefined);
    if (new Set(vs).size !== vs.length) return false;
  }
  return true;
}

// Self-checks, console only.
{
  let s = newSheet();
  console.assert(fits(s, 'red', 0, 5), 'empty sheet: anything fits');
  s.red[3] = 6;
  console.assert(!fits(s, 'red', 1, 6) && fits(s, 'red', 1, 5) && !fits(s, 'red', 5, 6) && fits(s, 'red', 5, 7), 'rows rise');
  console.assert(!fits(s, 'blue', 4, 6) && fits(s, 'blue', 4, 7), 'no number twice in a column');
  const f = newSheet();
  f.red = [1, 2, 3, 4, 5, 6, 7, 8, 12]; f.blue[0] = 4; f.blue[2] = 9; f.green[0] = 10;
  const sc = score(f);
  console.assert(sc.red === 12 && sc.blue === 2 && sc.green === 1 && sc.stars === 10, 'scoring');
  console.assert(validState(newGame({ names: ['A', 'B'] })), 'a new game is valid');
}
