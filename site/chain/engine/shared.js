// Pieces every Chain sheet version shares: blue's points table, the yellow triples, and checks for stored sheets.
// Rules from the prototype (artifacts/chain), all pending the owner's ruling (docs/plans/chain-spec-owner-2026-12-29.md).
export const BLUE_N = 8, YROWS = 4;
export const BLUE_BONUS = { 3: 'g', 6: 'g', 8: 'y' }; // blue box (1-based) -> the free mark it gives, in every version
export const BLUE_PTS = [0, 1, 2, 4, 7, 10, 14, 19, 25];

// Yellow: four rows of three. A row is one number three times; the first number written sets it. A full row gives a free blue.
export const yellowTargets = (s, v) => s.y.flatMap((row, i) => row.length < 3 && (!row.length || row[0] === v) ? ['y' + i] : []);
export const yellowFree = s => s.y.flatMap((row, i) => row.length && row.length < 3 ? [{ t: 'y' + i, v: row[0] }] : []);
export const yellowScore = s => s.y.reduce((a, row) => a + (row.length === 3 ? row[0] : 0), 0);

// Stored sheets are outside data (saves and rooms): these check shapes and ranges.
export const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const nums = (a, max, lo = 1, hi = 12) => Array.isArray(a) && a.length <= max && a.every(v => int(v, lo, hi));
export const okYellow = y => Array.isArray(y) && y.length === YROWS && y.every(row => nums(row, 3) && row.every(v => v === row[0]));
export const okPen = s => int(s.pen, 0, 100);
