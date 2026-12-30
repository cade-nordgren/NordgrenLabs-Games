// Crossix II boards and scoring. A board is data: its lanes and its rule numbers. The engine reads every rule from here,
// so a board can change (numbers, stars, a risky threshold, the free-cross options) without touching the engine.
// Pure: no DOM. docs/plans/crossix2-engine-contract.md has the schema.

const UP = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const DOWN = [...UP].reverse();

export const MAX_PLAYERS = 5; // on one device (the roster)
export const MAX_ONLINE = 8; // an online room, one phone each; validState allows up to this
export const MAX_LANES = 6;

export const triangular = n => n * (n + 1) / 2;
// Points for n crosses: 0, 1, 3, 6, ... (78 for twelve).
export const points = n => triangular(n);
export const POINTS = Array.from({ length: 13 }, (_, n) => triangular(n));

// Defaults for every lane and every board; a board lists only what differs.
const LANE = { die: true, lock: true, anyOrder: false, stars: [], risky: null };
const RULES = {
  marksBeforeLast: 5, // crosses a lane needs before its lock
  maxPenalties: 4, // the game ends at this many
  penalty: 5, // points each
  locksToEnd: 2, // closed lanes that end the game
  // Free crosses (lanes with stars). target 'next': the cell just right of the newest cross in an ordered lane (never
  // an any-order lane); 'any': any cell the lane would take now. sameLane: may go in the star's own lane. lock: may be
  // a lane's lock (it still needs marksBeforeLast crosses). chain: a free cross on a star earns another.
  bonus: { target: 'next', sameLane: false, lock: false, chain: false },
  // Sets: null, or { points }: a number crossed in every lane with a die is a set, worth points at the end.
  sets: null,
  // Hand-written sentences for the rules sheet, only for what the page cannot say from the numbers above.
  rules: [],
};

// The small rules a lane is made of. Every rule check in the engine goes through one of these.
export const lastIndex = ln => ln.nums.length - 1;
export const isLockCell = (ln, i) => ln.lock && i === lastIndex(ln);
export const laneCloses = ln => ln.lock; // only a lock closes a lane, and only a closed lane ends the game
export const takesColour = ln => ln.die; // a lane without a die takes the white sum only
export const isStar = (ln, i) => ln.stars.includes(i);

const lane = (id, name, nums, x = {}) => ({ id, name, nums, ...LANE, ...x });
const classic = () => [lane('red', 'Red', UP), lane('yellow', 'Yellow', UP), lane('green', 'Green', DOWN), lane('blue', 'Blue', DOWN)];
const board = (id, name, blurb, lanes, x = {}) => deepFreeze(checkBoard({ id, name, blurb, ...RULES, ...x, bonus: { ...RULES.bonus, ...x.bonus }, lanes }));

// The boards on offer, in menu order. Scrambled is the prototype's (artifacts/crossix-boards); the others' numbers come
// from the overnight simulations (game length and blowouts near Classic's).
export const BOARDS = [
  board('classic', 'Classic', 'The original sheet.', classic()),
  // The last cell of a lane is always its lock, whatever number it holds.
  board('scrambled', 'Scrambled', 'Each lane has its own mixed number order.', [
    lane('red', 'Red', [12, 10, 3, 9, 7, 6, 2, 5, 8, 4, 11]),
    lane('yellow', 'Yellow', [4, 7, 12, 6, 10, 5, 9, 3, 8, 11, 2]),
    lane('green', 'Green', [4, 6, 7, 12, 8, 3, 9, 5, 10, 11, 2]),
    lane('blue', 'Blue', [9, 3, 5, 4, 10, 7, 2, 6, 8, 11, 12]),
  ], { rules: ['The last number of each lane is its lock: red 11, yellow 2, green 2 and blue 12.', 'A 7 or an 8 can sit early in one lane and late in another, so look along every lane before you pick.'] }),
  board('switchback', 'Switchback', 'Lanes jump between low and high numbers. Rare numbers come first.', [
    lane('red', 'Red', [2, 11, 3, 4, 10, 9, 5, 6, 8, 7, 12]),
    lane('yellow', 'Yellow', [2, 9, 3, 4, 10, 11, 5, 6, 8, 7, 12]),
    lane('green', 'Green', [11, 12, 5, 10, 4, 9, 8, 3, 6, 7, 2]),
    lane('blue', 'Blue', [12, 11, 3, 10, 4, 9, 5, 8, 6, 7, 2]),
  ], { rules: ['The common numbers, 6, 7 and 8, sit near the end of every lane, so crossing early costs more skips.'] }),
  // Stars early in every lane, and a sixth cross before a lock, so free crosses do not cut the game short.
  board('bonus', 'Bonus squares', 'Cross a starred cell to earn a free cross elsewhere. Locks need six crosses.',
    classic().map(l => ({ ...l, stars: [2, 3] })), { marksBeforeLast: 6 }),
  // Seven numbers, so purple earns its share of points without a die of its own.
  board('fifth', 'Fifth lane', 'A purple lane of seven numbers, crossed in any order.',
    [...classic(), lane('purple', 'Purple', [2, 3, 6, 7, 9, 11, 12], { die: false, lock: false, anyOrder: true })]),
  // No doubling: every doubling version caused blowouts.
  board('risky', 'Risky lane', 'Blue scores only if you reach six crosses.',
    classic().map(l => l.id === 'blue' ? { ...l, risky: { min: 6, mult: 1, fail: 0 } } : l)),
  board('sets', 'Sets', 'Cross a number in all four colours for 8 points.', classic(), { sets: { points: 8 } }),
  // Red runs 4 to 10, the 10 its lock: still five crosses before it, so it locks sooner and scores at most 36.
  board('sprint', 'Sprint', 'Red is a short lane: quick to lock, worth less.',
    classic().map(l => l.id === 'red' ? { ...l, nums: [4, 5, 6, 7, 8, 9, 10] } : l),
    { rules: ['Red has no 2, 3, 11 or 12: its 10 is the lock, so red can close sooner, but it holds at most eight crosses.'] }),
];

export const boardOf = id => BOARDS.find(b => b.id === id) ?? null;

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

// A board must make sense before anything plays on it: thrown at load, so a bad edit fails every test at once.
export function checkBoard(b) {
  const fail = why => { throw new Error(`board ${b.id}: ${why}`); };
  const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
  if (!Array.isArray(b.lanes) || b.lanes.length < 1 || b.lanes.length > MAX_LANES) fail('1 to 6 lanes');
  if (!int(b.marksBeforeLast, 0, 11) || !int(b.maxPenalties, 1, 10) || !int(b.penalty, 0, 100) || !int(b.locksToEnd, 1, MAX_LANES)) fail('rule numbers');
  if (!Array.isArray(b.rules) || !b.rules.every(r => typeof r === 'string' && r.length)) fail('rules: an array of sentences');
  if (!['next', 'any'].includes(b.bonus.target) || ['sameLane', 'lock', 'chain'].some(k => typeof b.bonus[k] !== 'boolean')) fail('bonus options');
  if (b.lanes.filter(laneCloses).length < b.locksToEnd && b.lanes.some(laneCloses)) fail('fewer lockable lanes than locksToEnd');
  if (b.sets != null) {
    const dice = b.lanes.filter(takesColour), key = ln => [...ln.nums].sort((x, y) => x - y).join();
    if (!b.sets || !int(b.sets.points, 1, 100) || !dice.length || !dice.every(ln => key(ln) === key(dice[0]))) fail('sets: { points }, and every lane with a die holds the same numbers');
  }
  for (const ln of b.lanes) {
    const n = ln.nums;
    if (typeof ln.id !== 'string' || !Array.isArray(n) || n.length < 2 || n.length > 11) fail(`${ln.id}: 2 to 11 numbers`);
    if (!n.every(v => int(v, 2, 12)) || new Set(n).size !== n.length) fail(`${ln.id}: numbers 2 to 12, each once`);
    if (ln.anyOrder && ln.lock) fail(`${ln.id}: an any-order lane has no lock`);
    if (!Array.isArray(ln.stars) || !ln.stars.every(i => int(i, 0, n.length - 1) && !isLockCell(ln, i))) fail(`${ln.id}: stars on cells, never the lock`);
    if (ln.risky && !(int(ln.risky.min, 1, 12) && typeof ln.risky.mult === 'number' && typeof ln.risky.fail === 'number')) fail(`${ln.id}: risky { min, mult, fail }`);
  }
  return b;
}

export const emptySheet = (b, name) => ({
  name, marks: b.lanes.map(() => []), locks: b.lanes.map(() => false), penalties: 0,
  bonus: [], // free crosses earned and not yet taken: the lane of each star crossed, oldest first
  free: b.lanes.map(() => []), // which marks were free crosses, per lane (for the sheet and the score breakdown)
});

// A lock counts as one more cross in its lane.
export const crosses = (sheet, l) => sheet.marks[l].length + (sheet.locks[l] ? 1 : 0);

// A risky lane scores mult times its points with at least min crosses, and fail times its points with fewer.
export function laneScore(ln, n) {
  const base = points(n);
  if (!ln.risky) return { points: base, base, risky: null };
  const met = n >= ln.risky.min;
  return { points: base * (met ? ln.risky.mult : ln.risky.fail), base, risky: met };
}

// The numbers on a sets board that this sheet has crossed in every lane with a die (a lock cell counts once crossed),
// ascending; [] on other boards.
export function setsOf(b, sheet) {
  if (!b.sets) return [];
  const dice = b.lanes.flatMap((ln, l) => takesColour(ln) ? [l] : []);
  return [...b.lanes[dice[0]].nums].sort((x, y) => x - y)
    .filter(v => dice.every(l => sheet.marks[l].includes(b.lanes[l].nums.indexOf(v))));
}

// lanes: the points per lane; crosses, base (before risky), risky (null, or whether the threshold was met) and free
// (free crosses) per lane explain them; sets (the numbers completed) earn setPoints; penalty is points taken off.
export function score(b, sheet) {
  const per = b.lanes.map((ln, l) => ({ ...laneScore(ln, crosses(sheet, l)), crosses: crosses(sheet, l), free: sheet.free?.[l]?.length ?? 0 }));
  const lanes = per.map(x => x.points), penalty = sheet.penalties * b.penalty, sets = setsOf(b, sheet), setPoints = sets.length * (b.sets?.points ?? 0);
  return {
    lanes, crosses: per.map(x => x.crosses), base: per.map(x => x.base), risky: per.map(x => x.risky), free: per.map(x => x.free),
    sets, setPoints, penalties: sheet.penalties, penalty, total: lanes.reduce((a, c) => a + c, 0) + setPoints - penalty,
  };
}

// Players by total, highest first; ties keep seating order. Returns [{ i, rank, ...score }].
export function standings(b, players) {
  const rows = players.map((p, i) => ({ i, ...score(b, p) })).sort((x, y) => y.total - x.total || x.i - y.i);
  return rows.map(r => ({ ...r, rank: 1 + rows.filter(o => o.total > r.total).length }));
}
