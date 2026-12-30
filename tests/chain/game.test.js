// Chain sheet's shared game (site/chain/engine/core.js): the roll, simultaneous marking, free marks, Done, crosses, the
// end, illegal moves and stored-state checks. node --test "tests/chain/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VERSIONS, newGame, roll, write, free, skipFree, undo, done, skip, mayMark, canUndo, winners, totals, checkState, picks, rollsFor } from '../../site/chain/engine/core.js';

const start = (version = 1, first = 0) => newGame({ version, names: ['Ana', 'Ben', 'Cy'], first, firstRolls: [[5, 6, 2]] });

test('a new game: the roll-off winner rolls first, a fixed number of rolls', () => {
  const g = start(1, 2);
  assert.ok(checkState(g));
  assert.deepEqual([g.phase, g.roller, g.n, g.rolls], ['roll', 2, 0, 15]);
  assert.deepEqual([1, 2, 3, 4, 5].map(rollsFor), [16, 16, 15, 16, 15]);
  for (const v of [1, 2, 3, 4, 5]) assert.ok(checkState(newGame({ version: v, names: ['A', 'B'] })), `V${v} new game`);
});

test('the roller writes up to two numbers from different dice, everyone else one, all at once', () => {
  let g = start();
  assert.equal(roll(g, [1, 2, 7]), g, 'dice are 1 to 6');
  assert.equal(write(g, 1, [0], 'r'), g, 'nothing to write before a roll');
  g = roll(g, [2, 3, 5]);
  assert.deepEqual([g.phase, g.n, g.turns.map(t => t.left)], ['mark', 1, [2, 1, 1]]);
  assert.ok(checkState(g));
  // Ben (not the roller) writes first: nobody waits for the roller.
  const b = write(g, 1, [0, 1], 'g2'); // 2 + 3 = 5, V1 green box 2 shows 5
  assert.notEqual(b, g);
  assert.equal(b.sheets[1].g[2], true);
  assert.equal(write(b, 1, [2], 'r'), b, 'one number for a non-roller');
  assert.equal(write(g, 1, [0, 0], 'r'), g, 'two different dice');
  assert.equal(write(g, 1, [0, 1, 2], 'r'), g, 'at most two dice');
  assert.equal(write(g, 1, [3], 'r'), g, 'no fourth die');
  assert.equal(write(g, 1, [0], 'g0'), g, 'a 2 does not fit the green 3');
  g = write(b, 0, [2], 'b'); // Ana writes 5 in blue
  assert.equal(write(g, 0, [2], 'r'), g, 'that die is used');
  g = write(g, 0, [0, 1], 'r'); // 5 in red
  assert.deepEqual([g.sheets[0].b, g.sheets[0].r, g.turns[0].left], [[5], [5], 0]);
  assert.equal(write(g, 0, [0], 'r'), g, 'two numbers at most for the roller');
  assert.ok(checkState(g));
  g = done(g, 1); g = done(g, 0);
  assert.equal(g.phase, 'mark', 'waits for Cy');
  assert.equal(done(g, 1), g, 'done once');
  g = done(g, 2);
  assert.deepEqual([g.phase, g.roller, g.dice, g.turns, g.last], ['roll', 1, null, null, { k: 'roll', n: 1 }]);
  assert.deepEqual(g.sheets.map(s => s.pen), [0, 0, 0], 'only a roller who writes nothing takes a cross');
  assert.ok(checkState(g));
});

test('a roller who writes nothing takes a cross, minus 3', () => {
  let g = roll(start(), [1, 1, 1]);
  g = done(done(done(g, 0), 1), 2);
  assert.equal(g.sheets[0].pen, 1);
  assert.equal(VERSIONS[1].score(g.sheets[0]).total, -3);
});

test('free marks chain on your own sheet, must be placed or skipped before Done, and undo takes the roll back', () => {
  let g = start();
  g.sheets[0].b = [1, 2]; g.sheets[0].g[0] = g.sheets[0].g[1] = true; g.sheets[0].y[0] = [3, 3];
  g.before = null;
  g = roll(g, [4, 3, 6]);
  g = write(g, 0, [0], 'b'); // blue box 3: a free green
  assert.deepEqual(g.turns[0].queue, ['g']);
  assert.equal(done(g, 0), g, 'the free mark comes first');
  assert.equal(write(g, 0, [1], 'y0'), g, 'no new number while a free mark waits');
  assert.equal(free(g, 0, 'b'), g, 'a free green goes in green');
  g = free(g, 0, 'g2'); // finishes the top green row: a free yellow
  assert.deepEqual(g.turns[0].queue, ['y']);
  g = free(g, 0, 'y0'); // finishes yellow row 1: a free blue
  assert.deepEqual([g.turns[0].queue, g.sheets[0].y[0]], [['b'], [3, 3, 3]]);
  const s = skipFree(g, 0);
  assert.deepEqual(s.turns[0].queue, []);
  g = free(g, 0, 'b');
  assert.deepEqual(g.sheets[0].b, [1, 2, 4, 5]);
  assert.ok(checkState(g));
  assert.ok(canUndo(g, 0));
  const u = undo(g, 0);
  assert.deepEqual([u.sheets[0].b, u.sheets[0].g[2], u.turns[0].left], [[1, 2], false, 2]);
  assert.equal(undo(u, 0), u, 'nothing to undo');
  g = done(g, 0);
  assert.equal(undo(g, 0), g, 'no undo after Done');
});

test('free marks with nowhere to go are lost', () => {
  let g = start();
  g.sheets[0].b = [1, 2];
  g = roll(g, [3, 1, 1]);
  g.sheets[0].g = Array(9).fill(true); // V1: no open green box for the free green
  g.before = structuredClone(g.sheets);
  g = write(g, 0, [0], 'b');
  assert.deepEqual(g.turns[0].queue, []);
});

test('a quiet roller is skipped with no cross; a quiet player is done for the roll', () => {
  let g = start();
  assert.equal(skip(g, 1), g, 'only the roller can be skipped before a roll');
  g = skip(g, 0);
  assert.deepEqual([g.phase, g.roller, g.n, g.last, g.sheets[0].pen], ['roll', 1, 1, { k: 'skip', n: 1, p: 0 }, 0]);
  assert.ok(checkState(g));
  g = roll(g, [6, 6, 6]);
  g = done(done(g, 1), 0);
  g = skip(g, 2);
  assert.deepEqual([g.phase, g.roller, g.sheets[1].pen], ['roll', 2, 1]);
});

test('the game ends after its last roll; the highest total wins and ties share', () => {
  let g = newGame({ version: 2, names: ['A', 'B'] });
  for (let k = 0; k < g.rolls; k++) { g = roll(g, [1, 2, 3]); g = done(done(g, 0), 1); }
  assert.equal(g.phase, 'over');
  assert.ok(checkState(g));
  assert.deepEqual(g.sheets.map(s => s.pen), [8, 8]);
  assert.deepEqual(winners(g), [0, 1]);
  assert.equal(roll(g, [1, 1, 1]), g, 'no roll after the end');
});

test('random games play to the end on every version, valid at every step', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (const v of [1, 2, 3, 4, 5]) {
    let g = newGame({ version: v, names: ['A', 'B', 'C', 'D'], first: 1 }), steps = 0;
    while (g.phase !== 'over' && steps++ < 5000) {
      if (g.phase === 'roll') { g = roll(g, [1 + rnd(6), 1 + rnd(6), 1 + rnd(6)]); continue; }
      const p = g.turns.findIndex(t => !t.done), t = g.turns[p], R = VERSIONS[v];
      let h = g;
      if (t.queue.length) {
        const fs = R.freeTargets(g.sheets[p], t.queue[0]);
        h = rnd(5) ? free(g, p, fs[rnd(fs.length)].t) : skipFree(g, p);
      } else if (t.left && rnd(4)) {
        const opts = picks(g.dice, t.used).flatMap(o => R.targets(g.sheets[p], o.v).map(x => [o.dice, x]));
        if (opts.length) { const [ix, x] = opts[rnd(opts.length)]; h = write(g, p, ix, x); }
        else h = done(g, p);
      } else h = done(g, p);
      assert.notEqual(h, g, `V${v}: a legal move`);
      assert.ok(checkState(h), `V${v}: valid after step ${steps}`);
      g = h;
    }
    assert.equal(g.phase, 'over', `V${v} ends`);
    assert.equal(totals(g).length, 4);
  }
});

test('illegal moves and other players are refused', () => {
  let g = roll(start(), [2, 2, 2]);
  assert.equal(write(g, 3, [0], 'r'), g, 'no such player');
  assert.equal(write(g, -1, [0], 'r'), g);
  assert.equal(write(g, 1, [0], 'x9'), g, 'no such box');
  assert.equal(write(g, 1, ['0'], 'r'), g, 'dice by index');
  assert.equal(free(g, 1, 'r'), g, 'no free mark waiting');
  assert.equal(skipFree(g, 1), g);
  assert.equal(roll(g, [1, 1, 1]), g, 'one roll at a time');
  assert.ok(!mayMark(start(), 0), 'nobody marks before the roll');
});

test('a bad stored state is refused', () => {
  const g = roll(start(), [1, 2, 3]);
  assert.ok(checkState(g));
  assert.ok(!checkState({ ...g, v: 2 }));
  assert.ok(!checkState({ ...g, version: 6 }), 'no such version');
  assert.ok(!checkState({ ...g, rolls: 99 }), 'the roll count is fixed');
  assert.ok(!checkState({ ...g, roller: 1 }), 'the roller follows seat order');
  assert.ok(!checkState({ ...g, dice: [1, 2, 9] }));
  const fall = structuredClone(g); fall.sheets[0].b = [5, 4];
  assert.ok(!checkState(fall), 'V1 blue must rise');
  const tri = structuredClone(g); tri.sheets[1].y[0] = [4, 5];
  assert.ok(!checkState(tri), 'a yellow row is one number');
  const q = structuredClone(g); q.turns[0].queue = ['z'];
  assert.ok(!checkState(q), 'free marks are zone letters');
  const two = newGame({ version: 2, names: ['A', 'B'] }); two.sheets[0].g[0] = [5, 9];
  assert.ok(!checkState(two), 'V2 pairs make 13');
  const pot = newGame({ version: 5, names: ['A', 'B'] }); pot.sheets[0].r[0] = [8, 1];
  assert.ok(!checkState(pot), 'V5: nothing after a pot is hit');
  assert.ok(!checkState(null) && !checkState({}));
});
