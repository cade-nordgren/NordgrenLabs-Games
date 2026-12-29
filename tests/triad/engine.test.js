// Triad's rules (site/triad/engine.js): node --test "tests/triad/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSheet, fits, score, newGame, roll, reroll, write, miss, pass, skip, mayAct, winners, validState, total } from '../../site/triad/engine.js';

const start = (first = 0) => newGame({ names: ['Ana', 'Ben', 'Cy'], first, firstRolls: [[6, 2, 3]] });
const R = [true, false, false], RB = [true, true, false];

test('the roller picks dice, may roll them once more, then writes in a rolled row', () => {
  let g = start(1);
  assert.ok(validState(g));
  assert.equal(g.roller, 1, 'the roll-off winner rolls first');
  assert.equal(roll(g, [false, false, false], [1, 2, 3]), g, 'at least one die');
  assert.equal(write(g, 1, 'red', 0), g, 'nothing to write before a roll');
  g = roll(g, RB, [3, 4, 6]);
  assert.deepEqual([g.phase, g.dice, total(g), g.n], ['rolled', [3, 4, null], 7, 1]);
  assert.equal(write(g, 0, 'red', 0), g, 'the others wait for the roller');
  assert.equal(pass(g, 1), g, 'the roller cannot pass');
  g = reroll(g, [5, 6, 1]);
  assert.deepEqual([g.dice, g.rerolled, g.n], [[5, 6, null], true, 2]);
  assert.equal(reroll(g, [1, 1, 1]), g, 'one re-roll only');
  assert.equal(write(g, 1, 'green', 0), g, 'green was not rolled');
  g = write(g, 1, 'blue', 4);
  assert.deepEqual([g.phase, g.sheets[1].blue[4], g.done], ['others', 11, [false, true, false]]);
  assert.ok(validState(g));
});

test('the others write or pass in any order, then the next player rolls', () => {
  let g = roll(start(), R, [4, 1, 1]);
  g = miss(g);
  assert.deepEqual([g.sheets[0].miss, g.phase], [1, 'others']);
  assert.ok(mayAct(g, 2) && mayAct(g, 1) && !mayAct(g, 0));
  g = write(g, 2, 'red', 3);
  assert.equal(write(g, 2, 'red', 4), g, 'one write a roll');
  assert.ok(validState(g));
  g = pass(g, 1);
  assert.deepEqual([g.phase, g.roller, g.round, g.dice, g.last], ['roll', 1, 1, null, { k: 'roll', p: 0, total: 4 }]);
  g = skip(g, 1); g = skip(g, 2); // two quiet turns: back to the first player, a new round
  assert.deepEqual([g.roller, g.round], [0, 2]);
  assert.ok(validState(g));
});

test('rows rise, no number twice in a column, and sheets score as approved', () => {
  const s = newSheet();
  s.red[3] = 6; // column 5
  assert.ok(!fits(s, 'red', 1, 6) && fits(s, 'red', 1, 5) && !fits(s, 'red', 5, 6) && fits(s, 'red', 5, 7));
  assert.ok(!fits(s, 'blue', 4, 6) && !fits(s, 'green', 2, 6), 'column 5 holds the 6 already');
  assert.ok(!fits(s, 'red', 9, 12) && !fits(s, 'red', 3, 9), 'no box past the row, and none twice');
  const f = newSheet();
  f.red = [1, 2, 3, 4, 5, 6, 7, 8, 12]; f.blue[0] = 4; f.blue[2] = 9; f.green[0] = 10; f.miss = 2;
  assert.deepEqual(score(f), { red: 12, blue: 2, green: 1, stars: 10, total: 15 });
});

test('two full rows or four misthrows end the game after that roll', () => {
  let g = start();
  g.sheets[0].red = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  g.sheets[0].blue = [2, 3, 4, 5, 6, 7, 8, 9, null];
  g = roll(g, RB, [5, 5, 1]); // 10: blue's last box
  g = write(g, 0, 'blue', 8);
  assert.equal(g.phase, 'others', 'the roll finishes first');
  assert.ok(validState(g));
  g = pass(pass(g, 1), 2);
  assert.equal(g.phase, 'over');
  assert.ok(validState(g));
  assert.deepEqual(winners(g), [0]);
  let m = start();
  m.sheets[2].miss = 3;
  m.roller = 2;
  m = pass(pass(miss(roll(m, R, [1, 1, 1])), 0), 1);
  assert.equal(m.phase, 'over');
});

test('a bad stored state is refused', () => {
  const g = start();
  assert.ok(!validState({ ...g, v: 2 }));
  const bad = structuredClone(g); bad.sheets[0].red[0] = 5; bad.sheets[0].red[1] = 4;
  assert.ok(!validState(bad), 'a falling row');
  const col = structuredClone(g); col.sheets[0].red[0] = 5; col.sheets[0].blue[1] = 5; // both column 2
  assert.ok(!validState(col), 'a number twice in a column');
  assert.ok(!validState({ ...g, phase: 'rolled' }), 'a roll with no dice');
});
