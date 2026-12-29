// Bank's online rules (site/bank/engine.js): node --test "tests/bank/*.test.js"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, roll, decide, boo, roller, viewFor, hiding, validState } from '../../site/bank/engine.js';

const start = (rounds = 2, first = 1) => newGame({ names: ['Ana', 'Ben', 'Cy'], rounds, first, firstRolls: [[1, 6, 2]] });
const all = (g, bank = false) => g.decided.reduce((s, d, i) => d ? s : decide(s, i, bank), g);

test('the first two rolls ask nothing; from the third, everyone still in passes or banks before the next player rolls', () => {
  let g = start();
  assert.ok(validState(g));
  assert.equal(roller(g), 1, 'the roll-off winner rolls first');
  assert.equal(decide(g, 0, true), g, 'nothing to decide before a roll');
  g = roll(g, [3, 4]);
  assert.deepEqual([g.pot, g.phase, g.n, g.rolls, g.dice, g.msg, roller(g)], [70, 'roll', 1, 1, [3, 4], 'Ben rolled a safe seven. Plus 70.', 2]);
  assert.equal(decide(g, 0, true), g, 'no banking on the first two rolls');
  g = roll(g, [2, 2]);
  assert.deepEqual([g.pot, g.phase, roller(g)], [74, 'roll', 0], 'safe doubles only add, and the second roll asks nothing either');
  g = roll(g, [1, 2]);
  assert.deepEqual([g.pot, g.phase, g.decided], [77, 'decide', [false, false, false]], 'the third roll asks everyone');
  assert.equal(roll(g, [1, 1]), g, 'no roll until everyone has answered');
  g = decide(g, 0, false);
  assert.equal(decide(g, 0, true), g, 'one answer per roll');
  assert.equal(decide(g, 7, true), g, 'not a seat');
  g = decide(g, 2, true);
  assert.deepEqual([g.scores, g.banked, g.phase], [[0, 0, 77], [null, null, 77], 'decide']);
  g = decide(g, 1, false);
  assert.deepEqual([g.phase, roller(g)], ['roll', 1]);
  g = roll(g, [5, 5]);
  assert.deepEqual([g.pot, g.decided], [154, [false, false, true]], 'Cy banked, so has nothing to decide');
  g = all(g);
  assert.deepEqual([g.phase, roller(g)], ['roll', 0], 'and the roll goes past Cy to Ana');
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

test('the last player in is never asked: they roll again, or bank instead', () => {
  let g = start();
  for (const d of [[1, 2], [1, 3], [2, 3]]) g = roll(g, d);
  g = decide(g, 0, true);
  g = decide(g, 1, true);
  assert.deepEqual([g.phase, roller(g), g.banked], ['roll', 2, [12, 12, null]], 'only Cy is left, so nobody waits for an answer');
  assert.equal(decide(g, 0, true), g, 'a banked player has nothing to bank');
  assert.equal(decide(g, 2, false), g, 'continuing is just rolling');
  const on = roll(g, [3, 3]);
  assert.deepEqual([on.phase, on.pot, roller(on)], ['roll', 24, 2], 'no question after their own roll either');
  const out = decide(on, 2, true);
  assert.deepEqual([out.round, out.scores, out.msg], [2, [12, 12, 24], 'Everyone banked.']);
  assert.ok(validState(g) && validState(on) && validState(out));
  const early = roll(roll({ ...start(), banked: [0, null, 0] }, [1, 1]), [1, 2]);
  assert.equal(decide(early, 1, true), early, 'not before the third roll');
});

test('when everyone has banked the round ends; after the last round the game is over', () => {
  let g = start(1);
  for (const d of [[1, 1], [1, 2], [6, 5]]) g = roll(g, d);
  g = all(g, true);
  assert.deepEqual([g.phase, g.round, g.scores, g.msg], ['over', 2, [16, 16, 16], 'Everyone banked.']);
  assert.ok(validState(g));
  assert.equal(roll(g, [1, 1]), g);
  assert.equal(decide(g, 0, true), g);
});

test('after a seven each player may boo once, until the next roll', () => {
  let g = start();
  assert.equal(boo(g, 0), g, 'nothing to boo before a seven');
  for (const d of [[1, 2], [1, 3], [2, 3]]) g = roll(g, d);
  g = roll(all(g), [3, 4]);
  assert.deepEqual([g.bust, g.round, g.boos], [true, 2, []]);
  g = boo(boo(g, 2), 0);
  assert.deepEqual(g.boos, [2, 0], 'in the order they came');
  assert.equal(boo(g, 2), g, 'once each');
  assert.ok(validState(g));
  assert.ok(!validState({ ...g, boos: [3] }) && !validState({ ...g, boos: 'x' }), 'only seats');
  const { boos, ...old } = g;
  assert.ok(validState(old), 'a game stored before boos existed is still a game');
  assert.deepEqual(boo(old, 1).boos, [1]);
  g = roll(g, [1, 1]);
  assert.deepEqual([g.bust, g.boos], [false, []], 'the next roll clears them');
  assert.equal(boo(g, 1), g);
  let end = start(1);
  for (const d of [[1, 2], [1, 3], [2, 3]]) end = roll(end, d);
  end = roll(all(end), [3, 4]);
  assert.deepEqual([end.phase, boo(end, 0)], ['over', end], 'not once the game is over');
});

test('stats count lucky and bad sevens, points lost, boos received and rolls', () => {
  let g = newGame({ names: ['A', 'B', 'C'], rounds: 2, first: 1 });
  g = roll(g, [3, 4]); // B: a seven on a safe roll
  g = roll(roll(g, [1, 2]), [2, 2]); // C, then A: three rolls, 77 in the bank
  g = decide(decide(decide(g, 0, true), 1, false), 2, false); // A banks 77
  g = roll(g, [6, 1]); // B ends the round: B and C lose 77 each
  assert.deepEqual(g.stats, { rolls: 4, lucky: [0, 1, 0], bad: [0, 1, 0], boos: [0, 0, 0], lost: [0, 77, 77] });
  g = boo(boo(g, 0), 1); // booing yourself counts too
  assert.deepEqual(g.stats.boos, [0, 2, 0], 'boos go to whoever rolled the seven');
  assert.ok(validState(g));
  assert.ok(!validState({ ...g, stats: { ...g.stats, lost: [0, 77] } }) && !validState({ ...g, stats: 'x' }), 'only whole stats');
  const { stats, ...old } = g;
  assert.ok(validState(old), 'a game stored before stats existed is still a game');
  assert.deepEqual(roll(old, [1, 1]).stats.rolls, 1, 'and counts from its next roll');
  assert.equal(boo({ ...old, boos: [] }, 2).stats, undefined);
});

test('hidden answers: in the last rounds a bank made on this roll shows to nobody else until everyone has answered', () => {
  const three = g => roll(roll(roll(g, [1, 2]), [1, 3]), [2, 3]); // 12 in the bank, everyone asked
  let g = three(newGame({ names: ['A', 'B', 'C', 'D'], rounds: 4, first: 0, hide: 3 }));
  assert.ok(validState(g) && !validState({ ...g, hide: 2 }), 'off, 3 or 5');
  g = decide(g, 1, true);
  assert.ok(!hiding(g), 'round 1 of 4 is not one of the last 3');
  assert.equal(viewFor(g, 0), g, 'so the bank shows');
  g.round = 2; // the first hidden round
  const seen = viewFor(g, 0);
  assert.deepEqual([seen.banked, seen.scores, seen.decided, roller(seen)], [[null, null, null, null], [0, 0, 0, 0], [false, true, false, false], 3]);
  assert.deepEqual(viewFor(g, 1), g, 'the one who banked sees their own bank');
  assert.deepEqual(g.scores, [0, 12, 0, 0], 'and the game itself is unchanged');
  g = roll(all(g), [2, 2]); // revealed, then the next roll doubles the bank: B's earlier bank still shows
  g = decide(g, 2, true);
  assert.deepEqual([viewFor(g, 0).banked, viewFor(g, 0).scores], [[null, 12, null, null], [0, 12, 0, 0]], 'only this roll\'s banks are hidden');
  g = all(g);
  assert.deepEqual([g.phase, viewFor(g, 0)], ['roll', g], 'the last answer shows them all');
  assert.ok(!hiding({ ...g, phase: 'decide', hide: 0 }) && hiding({ ...g, phase: 'decide', rounds: 2, round: 1, hide: 5 }), 'off is off; fewer rounds than 5 hides them all');
});

test('validState refuses a state that is not a game', () => {
  const g = roll(start(), [1, 2]);
  for (const bad of [null, {}, { ...g, v: 2 }, { ...g, phase: 'over' }, { ...g, dice: [0, 7] }, { ...g, scores: [1, 2] }, { ...g, turn: 3 },
    { ...g, banked: [null, -1, null] }, { ...g, names: ['Solo'] }, { ...g, rounds: 0 }]) assert.equal(validState(bad), false, JSON.stringify(bad));
});
