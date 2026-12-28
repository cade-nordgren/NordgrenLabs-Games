// Summit's rules as a plain module, shared by the page (index.html) and the Worker (server/summit.js). No DOM here.
// Columns 2 to 12 of a mountain; roll four dice, pair them, climb the pairs' totals with up to three climbers, stop to
// bank the climb or bust when no pairing climbs. Banking the top of a column claims it; three claimed columns win.
// The bust rule is the official one (owner ruling, artifacts/summit/RULINGS.md): one usable total is a legal move.

export const H = [3, 5, 7, 9, 11, 13, 11, 9, 7, 5, 3]; // steps in columns 2 to 12
export const MAX_ONLINE = 4;
export const WIN = 3;

const used = run => run.filter(x => x !== null).length;
const posOf = (g, p, run, i) => run[i] ?? g.prog[p][i];
const canAdv = (g, p, run, i) => g.claimed[i] < 0 && posOf(g, p, run, i) < H[i] && (run[i] !== null || used(run) < 3);
const step = (g, p, run, i) => { run[i] = posOf(g, p, run, i) + 1; };
export const climbersOut = g => used(g.run);

// Every legal climb for these dice: both totals when both fit (required), else each total that fits on its own.
// Each keeps the pairing it came from, with which pair it uses: { cols: [column index...], pairs: [{ d: [a, b], used }] }.
export function options(g, dice) {
  const p = g.turn, [a, b, c, d] = dice, out = new Map();
  const add = (cols, pr, use) => {
    const k = [...cols].sort((m, n) => m - n).join();
    if (!out.has(k)) out.set(k, { cols, pairs: pr.map((x, n) => ({ d: x, used: use[n] })) });
  };
  for (const pr of [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]]) {
    const i = pr[0][0] + pr[0][1] - 2, j = pr[1][0] + pr[1][1] - 2, r = [...g.run];
    if (canAdv(g, p, r, i)) { step(g, p, r, i); if (canAdv(g, p, r, j)) { add([i, j], pr, [true, true]); continue; } add([i], pr, [true, false]); }
    if (canAdv(g, p, [...g.run], j)) add([j], pr, [false, true]);
  }
  return [...out.values()];
}

// The exact chance that the next roll climbs nothing, over all 1296 rolls of four dice, in whole percent.
export function bustRisk(g) {
  let bust = 0;
  for (let n = 0; n < 1296; n++) if (!options(g, [n % 6 + 1, (n / 6 | 0) % 6 + 1, (n / 36 | 0) % 6 + 1, (n / 216 | 0) + 1]).length) bust++;
  return Math.round(bust / 12.96);
}

// first: who won the roll for first player; firstRolls: that roll's rounds, kept only to show them.
// n counts every roll of the game, so a late action can name the roll it was for.
export const newGame = ({ names, first = 0, firstRolls = [] }) => ({
  v: 1, names, first, firstRolls, prog: names.map(() => Array(11).fill(0)), claimed: Array(11).fill(-1),
  run: Array(11).fill(null), dice: null, phase: 'roll', turn: first, n: 0, turns: 0, winner: -1, last: null,
});

function endTurn(g, last) {
  g.last = last;
  g.turn = (g.turn + 1) % g.names.length;
  g.run = Array(11).fill(null);
  g.dice = null;
  g.phase = 'roll';
  g.turns++;
}

// The changes below return the same object when the move is not legal now.
export function roll(g, dice) {
  if (g.phase !== 'roll') return g;
  g = structuredClone(g);
  g.n++;
  if (!options(g, dice).length) endTurn(g, { k: 'bust', p: g.turn, dice, lost: g.run.flatMap((v, i) => v === null ? [] : [i]) });
  else { g.dice = dice; g.phase = 'choose'; g.last = null; }
  return g;
}

export function choose(g, cols) {
  if (g.phase !== 'choose') return g;
  const key = c => [...c].sort((a, b) => a - b).join();
  if (!Array.isArray(cols) || !options(g, g.dice).some(o => key(o.cols) === key(cols))) return g;
  g = structuredClone(g);
  for (const i of cols) step(g, g.turn, g.run, i);
  g.dice = null;
  g.phase = 'roll';
  return g;
}

export function stop(g) {
  if (g.phase !== 'roll' || !used(g.run)) return g;
  g = structuredClone(g);
  const p = g.turn, cols = [], won = [];
  g.run.forEach((v, i) => {
    if (v === null) return;
    g.prog[p][i] = v;
    cols.push(i);
    if (v === H[i]) { g.claimed[i] = p; won.push(i); }
  });
  const last = { k: 'stop', p, cols, won };
  if (g.claimed.filter(x => x === p).length >= WIN) {
    Object.assign(g, { phase: 'over', winner: p, last, run: Array(11).fill(null), dice: null });
    g.turns++;
  } else endTurn(g, last);
  return g;
}

// The player's turn ends with nothing banked: for a phone that has gone quiet (online), or a player who passes.
export function skip(g) {
  if (g.phase === 'over') return g;
  g = structuredClone(g);
  endTurn(g, { k: 'skip', p: g.turn });
  return g;
}

// Columns claimed by each player.
export const summits = g => g.names.map((_, p) => g.claimed.filter(x => x === p).length);

// A stored or received game is outside data: check its shape before playing it.
export function validState(g) {
  const int = (v, lo, hi = Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v >= lo && v <= hi;
  const n = g?.names?.length, cols = (a, ok) => Array.isArray(a) && a.length === 11 && a.every(ok);
  if (!g || g.v !== 1 || !int(n, 2, 8) || !g.names.every(x => typeof x === 'string' && x.length <= 40)) return false;
  if (!int(g.first, 0, n - 1) || !Array.isArray(g.firstRolls) || !int(g.turn, 0, n - 1) || !int(g.n, 0) || !int(g.turns, 0)) return false;
  if (!Array.isArray(g.prog) || g.prog.length !== n || !g.prog.every(r => cols(r, (v, i) => int(v, 0, H[i])))) return false;
  if (!cols(g.claimed, (w, i) => w === -1 || (int(w, 0, n - 1) && g.prog[w][i] === H[i]))) return false;
  if (!cols(g.run, (v, i) => v === null || (int(v, 1, H[i]) && v > g.prog[g.turn][i] && g.claimed[i] < 0)) || used(g.run) > 3) return false;
  if (!['roll', 'choose', 'over'].includes(g.phase)) return false;
  if (g.phase === 'choose' ? !(Array.isArray(g.dice) && g.dice.length === 4 && g.dice.every(d => int(d, 1, 6))) : g.dice !== null) return false;
  const won = summits(g);
  if (g.phase === 'over' ? !(int(g.winner, 0, n - 1) && won[g.winner] >= WIN) : !(g.winner === -1 && won.every(w => w < WIN))) return false;
  const L = g.last;
  return L === null || (!!L && ['stop', 'bust', 'skip'].includes(L.k) && int(L.p, 0, n - 1));
}

// Self-checks, console only.
{
  const t = newGame({ names: ['A', 'B'] });
  console.assert(options(t, [1, 1, 1, 1]).some(o => o.cols.join() === '0,0'), 'double 2 climbs twice');
  t.run = [null, 1, null, 1, null, 1, null, null, null, null, null];
  console.assert(options(t, [1, 1, 1, 1]).length === 0, 'three climbers elsewhere: bust');
  t.run = Array(11).fill(null); t.claimed[0] = 1; t.prog[1][0] = 3;
  console.assert(options(t, [1, 1, 3, 4]).map(o => o.cols.join()).includes('5'), 'a claimed column is skipped, the other total still climbs');
  t.claimed[0] = -1; t.prog[1][0] = 0; t.run = [null, null, null, null, 1, 1, 1, null, null, null, null];
  console.assert(bustRisk(t) === 8, 'climbers on 6, 7 and 8 bust 8% of the time');
  console.assert(validState(newGame({ names: ['A', 'B', 'C'] })), 'a new game is valid');
}
