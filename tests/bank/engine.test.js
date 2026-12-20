// Bank's online rules (site/bank/engine.js): node --test "tests/bank/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, decide, roller, validState } from '../../site/bank/engine.js';

const start = (rounds = 2, first = 1) => newGame({ names: ['Ana', 'Ben', 'Cy'], rounds, first, firstRolls: [[1, 6, 2]] });
const all = (g, bank = false) => g.decided.reduce((s, d, i) => d ? s : decide(s, i, bank), g);

test('a roll waits for everyone still in to pass or bank before the next player rolls', () => {
  let g = start();
  assert.ok(validState(g));
  assert.equal(roller(g), 1, 'the roll-off winner rolls first');
  assert.equal(decide(g, 0, true), g, 'nothing to decide before a roll');
  g = roll(g, [3, 4]);
  assert.deepEqual([g.pot, g.phase, g.n, g.rolls, g.dice, g.msg], [70, 'decide', 1, 1, [3, 4], 'Ben rolled a safe seven. Plus 70.']);
  assert.equal(roll(g, [1, 1]), g, 'no roll until everyone has answered');
  g = decide(g, 0, false);
  assert.equal(decide(g, 0, true), g, 'one answer per roll');
  assert.equal(decide(g, 7, true), g, 'not a seat');
  g = decide(g, 2, true);
  assert.deepEqual([g.scores, g.banked, g.phase], [[0, 0, 70], [null, null, 70], 'decide']);
  g = decide(g, 1, false);
  assert.deepEqual([g.phase, roller(g)], ['roll', 0], 'Cy banked, so the roll goes past them to Ana');
  g = roll(g, [2, 2]);
  assert.deepEqual([g.pot, g.decided], [74, [false, false, true]], 'safe doubles only add; Cy has nothing to decide');
  assert.ok(validState(g));
});

test('doubles double after three rolls; a seven then ends the round and the next one starts at once', () => {
  let g = start();
  for (const d of [[1, 2], [1, 3], [2, 3]]) g = all(roll(g, d));
  assert.deepEqual([g.pot, g.rolls], [12, 3]);
  g = roll(g, [5, 5]);
  assert.deepEqual([g.pot, g.msg], [24, 'Ben rolled doubles. The bank doubled to 24.']);
  g = decide(g, 0, true);
  g = all(g);
  g = roll(g, [6, 1]);
  assert.deepEqual([g.bust, g.round, g.pot, g.rolls, g.phase, g.scores, g.banked, g.msg],
    [true, 2, 0, 0, 'roll', [24, 0, 0], [null, null, null], 'Cy rolled a seven. 24 lost.']);
  assert.equal(roller(g), 0, 'the roll carries on round the table');
  assert.ok(validState(g));
});

test('when everyone has banked the round ends; after the last round the game is over', () => {
  let g = all(roll(start(1), [6, 5]), true);
  assert.deepEqual([g.phase, g.round, g.scores, g.msg], ['over', 2, [11, 11, 11], 'Everyone banked.']);
  assert.ok(validState(g));
  assert.equal(roll(g, [1, 1]), g);
  assert.equal(decide(g, 0, true), g);
});

test('validState refuses a state that is not a game', () => {
  const g = roll(start(), [1, 2]);
  for (const bad of [null, {}, { ...g, v: 2 }, { ...g, phase: 'over' }, { ...g, dice: [0, 7] }, { ...g, scores: [1, 2] }, { ...g, turn: 3 },
    { ...g, banked: [null, -1, null] }, { ...g, names: ['Solo'] }, { ...g, rounds: 0 }]) assert.equal(validState(bad), false, JSON.stringify(bad));
});
