import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, boardOf } from '../../site/crossix2/engine/boards.js';
import { newGame } from '../../site/crossix2/engine/reducer.js';
import { sheetView } from '../../site/crossix2/engine/moves.js';
import { laneTag, sheetRules, boardRules, scoringRules, endLine, countWord } from '../../site/crossix2/ui/text.js';

// A finished physical game with the given lanes closed (by the close toggle: nobody here holds a lock).
const overWith = (board, lanes, names = ['Ana', 'Ben']) => {
  const g = newGame({ board, mode: 'physical', names, seed: 1 });
  lanes.forEach(l => { g.closed[l] = true; });
  g.status = 'over';
  return g;
};

test('the end line says the true number of closed colours, in words', () => {
  assert.equal(endLine(overWith('classic', [0, 3])), 'Two colours are locked: red and blue.');
  assert.equal(endLine(overWith('classic', [0, 1, 3])), 'Three colours are locked: red, yellow and blue.');
  assert.equal(endLine(overWith('classic', [0, 1, 2, 3])), 'Four colours are locked: red, yellow, green and blue.');
  const g = overWith('classic', []);
  g.players[1].penalties = 4;
  assert.equal(endLine(g), 'Ben took a fourth penalty.');
  assert.equal(countWord(6), 'six');
});

test('every board has rules text from its data, and the numbers in it follow the data', () => {
  for (const b of BOARDS) {
    const all = [...sheetRules(b), ...boardRules(b), ...scoringRules(b)];
    assert.ok(all.length >= 4, b.id);
    for (const s of all) {
      assert.ok(/^[A-Z]/.test(s) && /[.:]$/.test(s), `${b.id}: ${s}`);
      assert.ok(!/\u2014|undefined|NaN|null/.test(s), `${b.id}: ${s}`);
    }
    for (const r of b.rules) assert.ok(boardRules(b).includes(r));
  }
  assert.match(sheetRules(boardOf('classic'))[0], /red and yellow run 2 to 12; green and blue run 12 to 2/);
  assert.match(sheetRules(boardOf('classic'))[2], /five crosses/);
  assert.match(sheetRules(boardOf('sprint'))[0], /Four lanes: red runs 4 to 10; yellow runs 2 to 12; green and blue run 12 to 2\./);
  assert.deepEqual(boardRules(boardOf('classic')), []);
  assert.match(boardRules(boardOf('risky')).join(' '), /Blue scores only if you reach 6 crosses \(the lock counts\)\. With fewer it scores nothing\./);
  assert.match(boardRules({ ...boardOf('risky'), lanes: [{ ...boardOf('risky').lanes[3], risky: { min: 6, mult: 2, fail: 0 } }] }).join(' '),
    /Blue is risky: with 6 or more crosses .* double its points, with fewer it scores nothing/, 'a doubling lane still reads right');
  assert.match(boardRules(boardOf('fifth')).join(' '), /Purple is crossed in any order.*Purple has no die.*Purple has no lock/);
  assert.match(boardRules(boardOf('bonus')).join(' '), /Starred cells: red, yellow, green and blue on their third and fourth cells\./);
  assert.match(sheetRules(boardOf('bonus'))[2], /six crosses/);
  assert.match(boardRules(boardOf('sets')).join(' '), /crossed the same number in every colour lane, that number is a set\. Each set scores 8 points at the end/);
  assert.match(scoringRules(boardOf('classic')).join(' '), /1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78\. .*minus 5.*fourth penalty or two colours are locked/);
  // A retuned board reads right with no wording change.
  const b = { ...boardOf('classic'), marksBeforeLast: 4, maxPenalties: 3, locksToEnd: 3 };
  assert.match(sheetRules(b)[2], /four crosses/);
  assert.match(scoringRules(b)[2], /third penalty or three colours are locked/);
});

test('lane tags come from the lane data and show risky progress', () => {
  const g = newGame({ board: 'risky', mode: 'physical', names: ['Ana'], seed: 1 });
  const v = sheetView(g, 0);
  assert.equal(laneTag(v[0]), '');
  assert.equal(laneTag(v[3]), 'Needs 6 \u00b7 0/6');
  assert.equal(laneTag({ ...v[3], risky: { min: 6, mult: 2, fail: 0 } }), 'Double with 6 crosses, else nothing \u00b7 0/6');
  const f = sheetView(newGame({ board: 'fifth', mode: 'physical', names: ['Ana'], seed: 1 }), 0);
  assert.equal(laneTag(f[4]), 'Any order, white sum only');
});
