// Lowdown rules: pure functions over a plain-JSON game state. The Worker runs them (server/lowdown.js) and sends each
// phone viewFor(state, seat), which hides every face-down card's value, the deck and the seed.
// A grid is 12 cells, row by row (3 rows of 4): column j is cells j, j+4, j+8. A cell is {c: value, u: face up, x: cleared}.
export const SIZE = 12, COLS = 4, LIMIT = 100, MIN = 2, MAX = 8;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (...n) => n.reduce((h, x) => Math.imul(h ^ (x | 0), 2654435761) >>> 0, 2166136261);

// 150 cards: five -2s, ten -1s, fifteen 0s and ten each of 1 to 12.
export function fullDeck() {
  const d = [], add = (v, n) => { for (let i = 0; i < n; i++) d.push(v); };
  add(-2, 5); add(-1, 10); add(0, 15);
  for (let v = 1; v <= 12; v++) add(v, 10);
  return d;
}
export function shuffle(a, r) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// players: the seat names, in turn order.
export function newGame({ players, seed }) {
  return newRound({ v: 1, players, seed: seed >>> 0, round: 1, totals: players.map(() => 0), rounds: [] });
}

// Deal a round: 12 face-down cards each, one card starts the discard pile. Everyone then turns over two.
export function newRound(g) {
  const deck = shuffle(fullDeck(), rng(mix(g.seed, g.round, 1)));
  const grids = g.players.map(() => deck.splice(-SIZE).map(c => ({ c, u: false, x: false })));
  return { ...g, phase: 'flip', deck, discard: [deck.pop()], grids, turn: 0, hold: null, needFlip: false,
    ender: null, left: 0, last: null, first: null, n: 0 };
}

// The opening flip: seat p turns over card i, two each. Once everyone has two up, play starts. Null when not allowed.
export function turnUp(g0, p, i) {
  const gr = g0?.grids[p];
  if (g0?.phase !== 'flip' || !gr || !Number.isInteger(i) || i < 0 || i >= SIZE || gr[i].u) return null;
  if (gr.filter(c => c.u).length >= 2) return null;
  const g = structuredClone(g0);
  g.grids[p][i].u = true;
  return g.grids.every(x => x.filter(c => c.u).length === 2) ? start(g) : g;
}

// Everyone has turned two cards. Every round the highest pair goes first (owner, 2026-12-28); a tie is settled by
// cutting cards (highest cut wins, cut again on a tie).
export function start(g) {
  const grids = g.grids;
  let first;
  {
    const sums = grids.map(gr => gr.reduce((s, c) => s + (c.u ? c.c : 0), 0)), top = Math.max(...sums);
    let tied = sums.map((_, i) => i).filter(i => sums[i] === top);
    const cuts = [], r = rng(mix(g.seed, g.round, 2)), pool = fullDeck();
    while (tied.length > 1) {
      const vals = tied.map(() => pool[Math.floor(r() * pool.length)]), m = Math.max(...vals);
      cuts.push(tied.map((p, k) => [p, vals[k]]));
      tied = tied.filter((_, k) => vals[k] === m);
    }
    first = { p: tied[0], why: 'flips', sums, cuts };
  }
  return { ...g, phase: 'play', grids, turn: first.p, first };
}

const hidden = gr => gr.some(c => !c.x && !c.u);

// One step of a turn by seat p. Returns the new state, or null when the step isn't allowed.
// {t:'deck'} draw, {t:'discard'} take the top discard, {t:'place', i} swap the held card in,
// {t:'toss'} discard the card drawn from the deck (then {t:'flip', i} turns a face-down card),
// {t:'back'} put a card taken from the discard pile back, {t:'untoss'} take a discarded drawn card back into your hand
// before turning anything over: both are undos, since nothing new was seen. A deck draw can't be undone.
export function act(g0, p, a) {
  if (!g0 || g0.phase !== 'play' || g0.turn !== p) return null;
  const g = structuredClone(g0), mine = g.grids[p];
  const cell = Number.isInteger(a.i) && a.i >= 0 && a.i < SIZE ? mine[a.i] : null;
  const free = !g.hold && !g.needFlip;
  if (a.t === 'deck' && free) {
    if (!g.deck.length) refill(g);
    g.hold = { c: g.deck.pop(), from: 'deck' };
    g.last = { p, t: 'deck' }; g.n++;
    return g;
  }
  if (a.t === 'discard' && free && g.discard.length) {
    g.hold = { c: g.discard.pop(), from: 'discard', prev: g.last ?? null };
    g.last = { p, t: 'discard', c: g.hold.c }; g.n++;
    return g;
  }
  if (a.t === 'back' && g.hold?.from === 'discard') {
    g.discard.push(g.hold.c);
    g.last = g.hold.prev; g.hold = null; g.n--;
    return g;
  }
  if (a.t === 'untoss' && g.needFlip && g.last?.t === 'toss' && g.last.p === p) {
    g.hold = { c: g.discard.pop(), from: 'deck' };
    g.last = { p, t: 'deck' }; g.needFlip = false; g.n--;
    return g;
  }
  if (a.t === 'place' && g.hold && cell && !cell.x) {
    g.discard.push(cell.c);
    g.last = { p, t: 'place', i: a.i, c: g.hold.c, out: cell.c, was: cell.u, from: g.hold.from };
    mine[a.i] = { c: g.hold.c, u: true, x: false };
    g.hold = null;
    return finish(g, p);
  }
  if (a.t === 'toss' && g.hold?.from === 'deck' && hidden(mine)) {
    g.discard.push(g.hold.c);
    g.last = { p, t: 'toss', c: g.hold.c };
    g.hold = null; g.needFlip = true; g.n++;
    return g;
  }
  if (a.t === 'flip' && g.needFlip && cell && !cell.x && !cell.u) {
    cell.u = true; g.needFlip = false;
    g.last = { ...g.last, t: 'flip', i: a.i, shown: cell.c };
    return finish(g, p);
  }
  return null;
}

// The deck ran out: shuffle the discard pile, all but its top card, into a new deck.
function refill(g) {
  const top = g.discard.pop();
  g.deck = shuffle(g.discard, rng(mix(g.seed, g.round, g.n, 3)));
  g.discard = [top];
}

// Three face-up cards of the same value in a column are cleared onto the discard pile.
export function clearColumns(g, p) {
  const gr = g.grids[p], cleared = [];
  for (let j = 0; j < COLS; j++) {
    const col = [j, j + COLS, j + 2 * COLS].map(i => gr[i]);
    if (col.every(c => !c.x && c.u && c.c === col[0].c)) {
      col.forEach(c => { c.x = true; g.discard.push(c.c); });
      cleared.push(j);
    }
  }
  return cleared;
}

function finish(g, p) {
  const cleared = clearColumns(g, p);
  if (cleared.length) g.last.cleared = cleared;
  g.n++;
  if (g.ender === null) {
    if (!hidden(g.grids[p])) { g.ender = p; g.left = g.players.length - 1; g.last.ended = true; }
  } else g.left--;
  if (g.ender !== null && g.left <= 0) return score(g);
  g.turn = (g.turn + 1) % g.players.length;
  return g;
}

export const points = gr => gr.reduce((s, c) => s + (c.x ? 0 : c.c), 0);

// Everything is turned over and counted. Whoever ended the round scores double
// if their score is above zero and someone else scored the same or lower.
export function score(g) {
  g.grids = g.grids.map(gr => gr.map(c => ({ ...c, u: true })));
  const pts = g.grids.map(points), e = g.ender;
  const doubled = pts[e] > 0 && pts.some((s, i) => i !== e && s <= pts[e]);
  if (doubled) pts[e] *= 2;
  g.totals = g.totals.map((t, i) => t + pts[i]);
  g.rounds = [...g.rounds, { pts, ender: e, doubled }];
  g.hold = null; g.needFlip = false;
  g.phase = Math.max(...g.totals) >= LIMIT ? 'over' : 'scored';
  return g;
}

export const nextRound = g => g.phase === 'scored' ? newRound({ ...g, round: g.round + 1 }) : null;
export const rematch = g => g.phase === 'over'
  ? newRound({ ...g, seed: (g.seed + 1) >>> 0, round: 1, totals: g.players.map(() => 0), rounds: [], created: Date.now() })
  : null;
// Each phone's copy: face-down values, the deck's order and the seed never leave the server. The card in hand is
// public (everyone sees what was drawn), as at a real table.
export function viewFor(g, seat) {
  const { seed: _s, deck, ...v } = g;
  return { ...v, deck: deck.length, you: seat,
    grids: g.grids.map(gr => gr.map(c => c.u || c.x ? c : { c: null, u: false, x: false })) };
}

// A stored state, checked before the server uses it (the row comes from D1). Throws on anything malformed.
export function checkState(g) {
  const ok = v => Number.isInteger(v) && v >= -2 && v <= 12, n = g?.players?.length;
  const cell = c => c && typeof c === 'object' && ok(c.c) && typeof c.u === 'boolean' && typeof c.x === 'boolean';
  if (!g || !Number.isInteger(n) || n < MIN || n > MAX || !['flip', 'play', 'scored', 'over'].includes(g.phase)) throw new Error('bad lowdown state');
  if (!Array.isArray(g.grids) || g.grids.length !== n || !g.grids.every(gr => Array.isArray(gr) && gr.length === SIZE && gr.every(cell))) throw new Error('bad lowdown grids');
  if (!Array.isArray(g.deck) || !g.deck.every(ok) || !Array.isArray(g.discard) || !g.discard.every(ok)) throw new Error('bad lowdown piles');
  if (!Number.isInteger(g.turn) || g.turn < 0 || g.turn >= n || !Array.isArray(g.totals) || g.totals.length !== n) throw new Error('bad lowdown turn');
  if (g.hold !== null && !(g.hold && ok(g.hold.c) && ['deck', 'discard'].includes(g.hold.from))) throw new Error('bad lowdown hold');
}

export const winners = g => { const m = Math.min(...g.totals); return g.totals.map((t, i) => t === m ? i : -1).filter(i => i >= 0); };
