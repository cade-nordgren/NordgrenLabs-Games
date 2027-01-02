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
// A cell holds one number, or an array of numbers (a shared box: crossed by any one of them, once).
export const cellHas = (v, n) => Array.isArray(v) ? v.includes(n) : v === n;
export const lastIndex = ln => ln.nums.length - 1;
export const isLockCell = (ln, i) => ln.lock && i === lastIndex(ln);
export const laneCloses = ln => ln.lock; // only a lock closes a lane, and only a closed lane ends the game
export const takesColour = ln => ln.die; // a lane without a die takes the white sum only
export const isStar = (ln, i) => ln.stars.includes(i);

const lane = (id, name, nums, x = {}) => ({ id, name, nums, ...LANE, ...x });
const classic = () => [lane('red', 'Red', UP), lane('yellow', 'Yellow', UP), lane('green', 'Green', DOWN), lane('blue', 'Blue', DOWN)];
const board = (id, name, blurb, lanes, x = {}) => deepFreeze(checkBoard({ id, name, blurb, ...RULES, ...x, bonus: { ...RULES.bonus, ...x.bonus }, lanes }));

// The boards on offer, in menu order (Classic is Crossix itself, so it is not on the list). The numbers come from the
// overnight simulations and the owner's rulings.
const SPRINT_UP = [[2, 3], [4, 5], 6, 7, 8, [9, 10], [11, 12]], SPRINT_DOWN = [[12, 11], [10, 9], 8, 7, 6, [5, 4], [3, 2]];
export const BOARDS = [
  // shuffle: every game gets its own lanes, each a random order of 2 to 12 ending on a 2 or a 12 (see boardFor). The
  // lanes here only give the shape.
  board('scrambled', 'Scrambled', 'Every lane is shuffled for each game. Each lock is a 2 or a 12.', classic().map(l => ({ ...l, nums: UP })),
    { shuffle: true, rules: ['The last number of each lane, its lock, is a 2 or a 12: two lanes end on each.', 'A 7 or an 8 can sit early in one lane and late in another, so look along every lane before you pick.'] }),
  board('switchback', 'Switchback', 'Lanes jump between low and high numbers. Rare numbers come first, 6, 7 and 8 last.', [
    lane('red', 'Red', [2, 11, 3, 10, 4, 9, 5, 8, 6, 7, 12]),
    lane('yellow', 'Yellow', [2, 11, 3, 10, 4, 9, 5, 8, 6, 7, 12]),
    lane('green', 'Green', [12, 3, 11, 4, 10, 5, 9, 6, 8, 7, 2]),
    lane('blue', 'Blue', [12, 3, 11, 4, 10, 5, 9, 6, 8, 7, 2]),
  ], { rules: ['The common numbers, 6, 7 and 8, are the last three before the lock in every lane, so crossing them early costs more skips.'] }),
  // The owner's ruling (2026-12-31): two stars a lane, placed anew for each game and never on a 2 or a 12 (see boardFor;
  // the stars here only say how many), and a free cross on a star earns another. A sixth cross before a lock, so
  // free crosses do not cut the game short.
  board('bonus', 'Bonus squares', 'Stars move every game, and free crosses chain. Locks need six crosses.',
    classic().map(l => ({ ...l, stars: [2, 3] })), { marksBeforeLast: 6, shuffle: 'stars', bonus: { chain: true } }),
  // A full 2 to 12 purple lane, crossed in any order with the white sum only.
  board('fifth', 'Fifth lane', 'A purple lane of 2 to 12, crossed in any order.',
    [...classic(), lane('purple', 'Purple', UP, { die: false, lock: false, anyOrder: true })]),
  // No doubling: every doubling version caused blowouts.
  board('risky', 'Risky lane', 'Blue scores only if you reach six crosses.',
    classic().map(l => l.id === 'blue' ? { ...l, risky: { min: 6, mult: 1, fail: 0 } } : l)),
  board('sets', 'Sets', 'Cross a number in all four colors for 8 points.', classic(), { sets: { points: 8 } }),
  // Seven boxes a lane, some shared by two numbers; the last box is the lock. The usual five crosses before a lock and two locks
  // to end: of the lock rules simulated, the only one that keeps game length within a quarter of the original's.
  board('sprint', 'Sprint', 'Seven boxes a lane. A box with two numbers takes either one.',
    classic().map(l => ({ ...l, nums: l.id === 'red' || l.id === 'yellow' ? SPRINT_UP : SPRINT_DOWN }))),
];

export const boardOf = id => BOARDS.find(b => b.id === id) ?? null;

// ---- Shuffled boards. A game on one carries a board code (g.code); its lanes (shuffle: true) or its stars
// (shuffle: 'stars') are a pure function of the code, so every phone with the same code has the same sheet. Five
// characters, none that look alike.
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const isCode = c => typeof c === 'string' && c.length === 5 && [...c].every(x => CODE_CHARS.includes(x));
// A typed code as the page reads it: spaces dropped, lower case allowed. null when it is not a code.
export const readCode = s => { const c = String(s ?? '').replace(/\s/g, '').toUpperCase(); return isCode(c) ? c : null; };
// mulberry32, as the reducer's dice; kept apart so the shuffle never touches g.rng.
const prng = s => () => {
  let t = s = (s + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
// A code from any 32-bit number (a page's random seed, or the server's own).
export function codeFrom(n) {
  const r = prng(n ^ 0x2545F491);
  return Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(r() * CODE_CHARS.length)]).join('');
}
// The owner's ruling (2026-12-30, "Rare locks"): each lane's lock is a 2 or a 12, two of each, in random lanes. With
// any number as the lock a typical game ran a fifth shorter than the original's (board study, round 2).
const LOCK_NUMS = [2, 2, 12, 12];
// A uniform random order (Fisher-Yates); with `last`, that number is moved to the end and the rest stay uniform.
function shuffleLane(nums, r, last) {
  const a = [...nums];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.includes(last)) a.push(...a.splice(a.indexOf(last), 1));
  return a;
}
const shuffled = new Map(); // code and board id to the board played, so every render gets the same frozen object
// Stars for a lane: as many as it lists, on random cells, never a 2, a 12 or the lock.
const shuffleStars = (ln, r) => shuffleLane(ln.nums.flatMap((v, i) => cellHas(v, 2) || cellHas(v, 12) || isLockCell(ln, i) ? [] : [i]), r)
  .slice(0, ln.stars.length).sort((x, y) => x - y);
// The board a game is played on: a shuffled board with its lanes or stars for g.code, any other board as listed.
export function boardFor(g) {
  const b = boardOf(g.board);
  // shortcut: a 'stars' game saved before 2026-12-31 has no code and keeps the listed stars; drop this once none can be left.
  if (!b?.shuffle || (b.shuffle === 'stars' && g.code === undefined)) return b;
  const key = `${b.id}:${g.code}`;
  if (!shuffled.has(key)) {
    let h = 0x811C9DC5; // FNV-1a of the code seeds the shuffle
    for (const ch of String(g.code)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
    const r = prng(h), ends = b.shuffle === 'stars' ? null : shuffleLane(LOCK_NUMS, r);
    if (shuffled.size > 50) shuffled.clear();
    shuffled.set(key, deepFreeze({ ...b, code: g.code, lanes: b.lanes.map((ln, l) => ends ? { ...ln, nums: shuffleLane(ln.nums, r, ends[l]) } : { ...ln, stars: shuffleStars(ln, r) }) }));
  }
  return shuffled.get(key);
}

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
    if (b.lanes.some(ln => ln.nums.some(Array.isArray))) fail('sets: one number a cell'); // setsOf and setsView read cells as numbers
  }
  if (![undefined, false, true, 'stars'].includes(b.shuffle)) fail("shuffle: true (lanes), 'stars' or false");
  for (const ln of b.lanes) {
    const n = ln.nums, all = Array.isArray(n) ? n.flat() : [];
    if (typeof ln.id !== 'string' || !Array.isArray(n) || n.length < 2 || n.length > 11) fail(`${ln.id}: 2 to 11 cells`);
    if (!n.every(v => int(v, 2, 12) || (Array.isArray(v) && v.length >= 2 && v.every(x => int(x, 2, 12))))) fail(`${ln.id}: a cell is a number 2 to 12, or an array of them`);
    if (new Set(all).size !== all.length) fail(`${ln.id}: each number once in a lane`);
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
