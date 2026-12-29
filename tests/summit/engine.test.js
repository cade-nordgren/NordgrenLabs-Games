// Summit's rules (site/summit/engine.js): node --test "tests/summit/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, newGame, options, bustRisk, roll, choose, stop, skip, summits, validState, climbersOut } from '../../site/summit/engine.js';

const start = (first = 0) => newGame({ names: ['Ana', 'Ben', 'Cy'], first, firstRolls: [[6, 2, 3]] });
const cols = g => options(g, g.dice).map(o => o.cols.map(i => i + 2).sort((a, b) => a - b).join('+')).sort();

test('a roll offers every pairing that climbs; both totals are taken when both fit', () => {
  let g = start(1);
  assert.ok(validState(g));
  assert.equal(g.turn, 1, 'the roll-off winner starts');
  assert.equal(choose(g, [5]), g, 'nothing to choose before a roll');
  assert.equal(stop(g), g, 'nothing to bank before climbing');
  g = roll(g, [3, 4, 2, 6]);
  assert.deepEqual([g.phase, g.n, g.dice], ['choose', 1, [3, 4, 2, 6]]);
  assert.deepEqual(cols(g), ['5+10', '6+9', '7+8']);
  assert.equal(choose(g, [5]), g, 'a single total is refused when its pair fits too');
  assert.equal(roll(g, [1, 1, 1, 1]), g, 'no rolling while choosing');
  g = choose(g, [5, 6]); // 7 and 8
  assert.deepEqual([g.phase, g.dice, climbersOut(g), g.run[5], g.run[6]], ['roll', null, 2, 1, 1]);
  assert.ok(validState(g));
});

test('the pairs that fit are offered alone when only one fits (official rule)', () => {
  let g = start();
  g.run = [null, 1, null, null, 1, null, 1, null, null, null, null]; // climbers on 3, 6 and 8
  g = roll(g, [1, 2, 2, 4]);
  // pairings: 3+6, 3+6 (1+2, 2+4 and 1+2... ) and 5+4: only the 3 and 6 climb
  assert.deepEqual(cols(g), ['3+6']);
  g = start();
  g.run = [null, 1, null, null, 1, null, 1, null, null, null, null];
  g = roll(g, [1, 2, 5, 5]); // 3+10, 6+7, 7+6: only 3 fits (alone), 6 fits (alone)
  assert.deepEqual(cols(g), ['3', '6']);
});

test('a roll that climbs nothing busts: the climb is lost and the next player rolls', () => {
  let g = start();
  g.run = [null, 1, null, 1, null, 1, null, null, null, null, null]; // climbers on 3, 5 and 7
  const b = roll(g, [1, 1, 1, 1]);
  assert.deepEqual([b.phase, b.turn, b.turns, b.run.every(x => x === null), b.prog[0][1]], ['roll', 1, 1, true, 0]);
  assert.deepEqual(b.last, { k: 'bust', p: 0, dice: [1, 1, 1, 1], lost: [1, 3, 5] });
  assert.ok(validState(b));
});

test('stopping banks the climb, and banking a column top claims it for good', () => {
  let g = start();
  g.prog[0][0] = 2; g.run[0] = 3; g.run[10] = 1; // 2 at its top
  g = stop(g);
  assert.deepEqual([g.prog[0][0], g.prog[0][10], g.claimed[0], g.turn], [3, 1, 0, 1]);
  assert.deepEqual(g.last, { k: 'stop', p: 0, cols: [0, 10], won: [0] });
  assert.deepEqual(summits(g), [1, 0, 0]);
  g = roll(g, [1, 1, 3, 3]); // Ben: 2 is claimed, so only 6 climbs (and 4: 1+3, 1+3)
  assert.ok(!options(g, g.dice).some(o => o.cols.includes(0)), 'nobody climbs a claimed column');
  assert.ok(validState(g));
});

test('three summits win', () => {
  let g = start(2);
  for (const i of [0, 10, 1]) { g.prog[2][i] = H[i] - 1; }
  g.claimed[0] = 2; g.prog[2][0] = H[0];
  g.claimed[10] = 2; g.prog[2][10] = H[10];
  g.run[1] = H[1];
  g = stop(g);
  assert.deepEqual([g.phase, g.winner, summits(g)[2], g.turn], ['over', 2, 3, 2]);
  assert.ok(validState(g));
  assert.equal(roll(g, [1, 2, 3, 4]), g, 'nothing after the end');
  assert.equal(skip(g), g);
});

test('skip ends the turn with nothing banked', () => {
  let g = start();
  g = choose(roll(g, [3, 4, 2, 6]), [5, 6]);
  const s = skip(g);
  assert.deepEqual([s.turn, s.run.every(x => x === null), s.prog[0][5], s.last], [1, true, 0, { k: 'skip', p: 0 }]);
});

test('bust risk is exact', () => {
  const g = start();
  assert.equal(bustRisk(g), 0, 'no climbers out: every roll climbs');
  g.run[4] = g.run[5] = g.run[6] = 1;
  assert.equal(bustRisk(g), 8, '6, 7 and 8');
  g.run.fill(null); g.run[0] = g.run[1] = g.run[10] = 1;
  assert.ok(bustRisk(g) > 40, '2, 3 and 12 is a long shot');
});

test('a whole random game keeps a valid state and ends with a winner', () => {
  for (let k = 0; k < 30; k++) {
    let g = newGame({ names: ['A', 'B', 'C', 'D'], first: k % 4 });
    for (let i = 0; i < 5000 && g.phase !== 'over'; i++) {
      if (g.phase === 'choose') { const o = options(g, g.dice); g = choose(g, o[i % o.length].cols); }
      else if (climbersOut(g) && (bustRisk(g) > 25 || i % 3 === 0)) g = stop(g);
      else g = roll(g, Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)));
      assert.ok(validState(g), JSON.stringify(g));
    }
    assert.equal(g.phase, 'over');
    assert.ok(summits(g)[g.winner] >= 3, 'one stop can claim more than one summit');
  }
});

test('bad shapes are refused', () => {
  const g = start();
  for (const bad of [null, {}, { ...g, v: 2 }, { ...g, names: ['A'] }, { ...g, turn: 3 }, { ...g, phase: 'x' },
    { ...g, dice: [1, 2, 3, 4] }, { ...g, phase: 'choose' }, { ...g, claimed: [0, ...Array(10).fill(-1)] },
    { ...g, prog: g.prog.map(() => [99, ...Array(10).fill(0)]) }, { ...g, run: [1, 1, 1, 1, ...Array(7).fill(null)] }]) {
    assert.equal(validState(bad), false, JSON.stringify(bad));
  }
});
