// Lowdown rules (site/lowdown/engine/rules.js): node --test "tests/lowdown/*.test.js"
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, turnUp, act, nextRound, rematch, fullDeck, points, winners, rng, viewFor, checkState } from '../../site/lowdown/engine/rules.js';

// Everyone turns over their two cards, seat by seat, as the phones send them.
const deal = (g, flips) => flips.reduce((s, f, p) => f.reduce((x, i) => turnUp(x, p, i), s), g);

const g0 = () => newGame({ players: ['a', 'b', 'c'], seed: 42 });
// cleared cells went onto the discard pile, so they are not counted twice
const count = g => g.deck.length + g.discard.length + (g.hold ? 1 : 0) + g.grids.flat().filter(c => !c.x).length;

test('deal: 150 cards, 12 face down each, one on the discard', () => {
  const g = g0();
  assert.equal(fullDeck().length, 150);
  assert.equal(g.phase, 'flip');
  assert.ok(g.grids.every(gr => gr.length === 12 && gr.every(c => !c.u)));
  assert.equal(g.discard.length, 1);
  assert.equal(count(g), 150);
  assert.deepEqual(newGame({ players: ['a', 'b', 'c'], seed: 42 }).grids, g.grids, 'same seed, same deal');
});

test('first player: highest pair every round, ties settled by cuts', () => {
  const g = g0();
  g.grids = g.grids.map(gr => gr.map((c, i) => ({ ...c, c: i < 2 ? 5 : c.c })));
  const s = deal(g, [[0, 1], [0, 1], [0, 1]]);
  assert.equal(s.phase, 'play');
  assert.ok(s.first.cuts.length >= 1, 'all tied at 10: cuts were needed');
  const last = s.first.cuts.at(-1), m = Math.max(...last.map(x => x[1]));
  assert.deepEqual(last.filter(x => x[1] === m).map(x => x[0]), [s.first.p], 'one highest cut');
  const later = { ...g, round: 3, grids: g.grids.map((gr, p) => gr.map((c, i) => ({ ...c, c: i < 2 ? (p === 2 ? 12 : 1) : c.c }))) };
  assert.equal(deal(later, [[0, 1], [0, 1], [0, 1]]).turn, 2, 'round 3: still the highest pair');
});

test('turns: illegal steps are refused, swaps and tosses work, columns clear', () => {
  let g = deal(g0(), [[0, 1], [0, 1], [0, 1]]);
  const p = g.turn, o = (p + 1) % 3;
  assert.equal(act(g, o, { t: 'deck' }), null, 'not your turn');
  assert.equal(act(g, p, { t: 'place', i: 0 }), null, 'nothing held');
  let h = act(g, p, { t: 'deck' });
  assert.equal(act(h, p, { t: 'deck' }), null, 'already holding');
  const held = h.hold.c;
  h = act(h, p, { t: 'place', i: 5 });
  assert.deepEqual([h.grids[p][5], h.turn, h.hold], [{ c: held, u: true, x: false }, o, null]);
  assert.equal(count(h), 150);
  // toss then flip
  let t = act(g, p, { t: 'deck' });
  t = act(t, p, { t: 'toss' });
  assert.equal(act(t, p, { t: 'flip', i: 0 }), null, 'already face up');
  t = act(t, p, { t: 'flip', i: 7 });
  assert.equal(t.grids[p][7].u, true);
  assert.equal(act(act(g, p, { t: 'discard' }), p, { t: 'toss' }), null, 'a card from the discard must be swapped in');
  // column clear
  const c = structuredClone(g);
  [0, 4, 8].forEach(i => { c.grids[p][i] = { c: 7, u: i !== 8, x: false }; });
  c.discard.push(7);
  const cl = act(act(c, p, { t: 'discard' }), p, { t: 'place', i: 8 });
  assert.deepEqual(cl.last.cleared, [0]);
  assert.ok([0, 4, 8].every(i => cl.grids[p][i].x));
  assert.equal(points(cl.grids[p]), cl.grids[p].reduce((s, x, i) => s + ([0, 4, 8].includes(i) ? 0 : x.c), 0));
});

test('round end: last card flipped gives everyone else one turn, the ender doubles when not lowest', () => {
  let g = deal(g0(), [[0, 1], [0, 1], [0, 1]]);
  const p = g.turn;
  g.grids[p] = g.grids[p].map((c, i) => ({ c: 4, u: i !== 11, x: false }));
  g.grids[p][3].c = 9; // no column of equals
  g = act(act(g, p, { t: 'deck' }), p, { t: 'toss' });
  g = act(g, p, { t: 'flip', i: 11 });
  assert.deepEqual([g.ender, g.left, g.phase], [p, 2, 'play']);
  for (let k = 0; k < 2; k++) { const q = g.turn; g = act(act(g, q, { t: 'deck' }), q, { t: 'place', i: 2 }); }
  assert.ok(['scored', 'over'].includes(g.phase));
  const r = g.rounds[0], raw = points(g.grids[p]);
  const lowest = r.pts.every((s, i) => i === p || s > raw);
  assert.equal(r.doubled, raw > 0 && !lowest);
  assert.equal(r.pts[p], r.doubled ? raw * 2 : raw);
  assert.ok(g.grids.flat().every(c => c.u), 'all revealed');
  const n = nextRound({ ...g, phase: 'scored' });
  assert.deepEqual([n.round, n.phase], [2, 'flip']);
});

test('a whole game with random legal moves ends with someone at 100+', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const r = rng(seed);
    let g = newGame({ players: ['a', 'b', 'c', 'd'].slice(0, 2 + (seed % 3)), seed });
    let steps = 0;
    while (g.phase !== 'over' && steps++ < 20000) {
      if (g.phase === 'flip') g = deal(g, g.players.map(() => [0, 5]));
      else if (g.phase === 'scored') g = nextRound(g);
      else {
        const p = g.turn, gr = g.grids[p], pick = f => { const ids = gr.map((c, i) => f(c) ? i : -1).filter(i => i >= 0); return ids[Math.floor(r() * ids.length)]; };
        let n = act(g, p, { t: r() < 0.5 ? 'deck' : 'discard' });
        if (n.hold.from === 'deck' && r() < 0.5 && gr.some(c => !c.x && !c.u)) n = act(act(n, p, { t: 'toss' }), p, { t: 'flip', i: pick(c => !c.x && !c.u) });
        else n = act(n, p, { t: 'place', i: pick(c => !c.x) });
        assert.ok(n, 'legal move');
        assert.equal(count(n), 150, 'no card lost');
        g = n;
      }
    }
    assert.equal(g.phase, 'over', `seed ${seed} finished`);
    assert.ok(Math.max(...g.totals) >= 100);
    assert.ok(winners(g).length >= 1);
    const again = rematch(g);
    assert.deepEqual([again.round, again.totals.every(t => t === 0), again.phase], [1, true, 'flip']);
  }
});

test('put back: a card taken from the discard pile can go back, a drawn one cannot', () => {
  let g = deal(g0(), [[0, 1], [0, 1], [0, 1]]);
  const p = g.turn, before = structuredClone(g);
  const took = act(g, p, { t: 'discard' });
  assert.deepEqual(act(took, p, { t: 'back' }), before, 'exactly as before the take');
  const drew = act(g, p, { t: 'deck' });
  assert.equal(act(drew, p, { t: 'back' }), null);
});

test('take back: a discarded drawn card can come back until a card is turned over', () => {
  const g = deal(g0(), [[0, 1], [0, 1], [0, 1]]), p = g.turn;
  const drew = act(g, p, { t: 'deck' }), tossed = act(drew, p, { t: 'toss' });
  assert.deepEqual(act(tossed, p, { t: 'untoss' }), drew, 'exactly as before the discard');
  const flipped = act(tossed, p, { t: 'flip', i: 5 });
  assert.equal(act(flipped, p, { t: 'untoss' }), null, 'not after turning a card over');
  assert.deepEqual(Object.entries(fullDeck().reduce((n, v) => (n[v] = (n[v] || 0) + 1, n), {})).sort((a, b) => a[0] - b[0]),
    [[-2, 5], [-1, 10], [0, 15], ...Array.from({ length: 12 }, (_, k) => [k + 1, 10])].map(([v, n]) => [String(v), n]), 'a real deck: five -2s, ten -1s, fifteen 0s, ten of each 1 to 12');
});

test('opening flips: two each, your own only, then play starts', () => {
  let g = g0();
  assert.equal(turnUp(g, 0, 12), null, 'no such card');
  g = turnUp(g, 0, 3);
  assert.equal(turnUp(g, 0, 3), null, 'already up');
  g = turnUp(g, 0, 4);
  assert.equal(turnUp(g, 0, 5), null, 'two is the most');
  assert.equal(act(g, 0, { t: 'deck' }), null, 'no turns before everyone has flipped');
  g = turnUp(turnUp(g, 1, 0), 1, 1);
  assert.equal(g.phase, 'flip');
  g = turnUp(turnUp(g, 2, 0), 2, 11);
  assert.equal(g.phase, 'play');
  assert.equal(turnUp(g, 2, 5), null, 'not after play starts');
});

test('each phone sees only face-up values; the deck and the seed stay on the server', () => {
  const g = deal(g0(), [[0, 1], [0, 1], [0, 1]]), v = viewFor(g, 1);
  assert.equal(v.seed, undefined);
  assert.equal(v.deck, g.deck.length);
  assert.equal(v.you, 1);
  assert.ok(v.grids.every((gr, p) => gr.every((c, i) => c.c === (i < 2 ? g.grids[p][i].c : null))));
  assert.ok(!JSON.stringify(v).includes('"seed"'));
  checkState(g);
  assert.throws(() => checkState({ ...g, turn: 9 }));
  assert.throws(() => checkState({ ...g, grids: g.grids.slice(1) }));
});
