import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, boardOf, boardFor } from '../../site/crossix2/engine/boards.js';
import { newGame } from '../../site/crossix2/engine/reducer.js';
import { sheetView } from '../../site/crossix2/engine/moves.js';
import { laneTag, sheetRules, boardRules, scoringRules, endLine, countWord, cellText } from '../../site/crossix2/ui/text.js';

// A finished physical game with the given lanes closed (by the close toggle: nobody here holds a lock).
const overWith = (board, lanes, names = ['Ana', 'Ben']) => {
  const g = newGame({ board, mode: 'physical', names, seed: 1 });
  lanes.forEach(l => { g.closed[l] = true; });
  g.status = 'over';
  return g;
};

test('the end line says the true number of closed colors, in words', () => {
  assert.equal(endLine(overWith('sets', [0, 3])), 'Two colors are locked: red and blue.');
  assert.equal(endLine(overWith('sets', [0, 1, 3])), 'Three colors are locked: red, yellow and blue.');
  assert.equal(endLine(overWith('sets', [0, 1, 2, 3])), 'Four colors are locked: red, yellow, green and blue.');
  const g = overWith('sets', []);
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
  assert.match(sheetRules(boardOf('risky'))[0], /red and yellow run 2 to 12; green and blue run 12 to 2/);
  assert.match(sheetRules(boardOf('risky'))[2], /five crosses/);
  assert.equal(sheetRules(boardOf('sprint'))[0], 'Four lanes: red and yellow have 2-3, 4-5, 6, 7, 8, 9-10 and 11-12; green and blue have 12-11, 10-9, 8, 7, 6, 5-4 and 3-2. A box with two numbers is crossed by either number, once.');
  assert.match(sheetRules(boardOf('sprint'))[2], /five crosses/, 'the lock rule reads the board\'s number');
  assert.equal(sheetRules(boardOf('switchback'))[0], 'Four lanes: red and yellow have 2, 11, 3, 10, 4, 9, 5, 8, 6, 7 and 12; green and blue have 12, 3, 11, 4, 10, 5, 9, 6, 8, 7 and 2.');
  assert.match(sheetRules(boardOf('fifth'))[0], /^Five lanes: red, yellow and purple run 2 to 12; green and blue run 12 to 2\.$/);
  // Scrambled: shuffled for every game before there is one; the game's own numbers once there is.
  assert.match(sheetRules(boardOf('scrambled'))[0], /shuffled for every game/);
  const sb = boardFor({ board: 'scrambled', code: 'ABCDE' });
  assert.equal(sheetRules(sb)[0], `Four lanes: ${sb.lanes.map(ln => `${ln.id} has ${ln.nums.slice(0, -1).join(', ')} and ${ln.nums.at(-1)}`).join('; ')}.`);
  assert.match(boardOf('scrambled').blurb, /lock is a 2 or a 12/);
  assert.match(boardRules(boardOf('scrambled')).join(' '), /is a 2 or a 12: two lanes end on each/);
  assert.deepEqual([cellText(7), cellText([2, 3]), cellText([12, 11])], ['7', '2-3', '12-11']);
  assert.deepEqual(boardRules(boardOf('sets')).length, 1, 'only the sets line');
  assert.match(boardRules(boardOf('risky')).join(' '), /Blue scores only if you reach 6 crosses \(the lock counts\)\. With fewer it scores nothing\./);
  assert.match(boardRules({ ...boardOf('risky'), lanes: [{ ...boardOf('risky').lanes[3], risky: { min: 6, mult: 2, fail: 0 } }] }).join(' '),
    /Blue is risky: with 6 or more crosses .* double its points, with fewer it scores nothing/, 'a doubling lane still reads right');
  assert.match(boardRules(boardOf('fifth')).join(' '), /Purple is crossed in any order.*Purple has no die.*Purple has no lock/);
  // Bonus squares: no places to list before a game; the game's own stars once there is one. Free crosses chain.
  assert.match(boardRules(boardOf('bonus')).join(' '), /Two starred cells in every lane, placed anew for every game and never on a 2 or a 12\. .*A free cross on a star earns another\./);
  const stars = boardRules(boardFor({ board: 'bonus', code: 'ABCDE' }))[0];
  assert.match(stars, /^Starred cells: .*(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) cells/);
  assert.doesNotMatch(stars, /first|eleventh/);
  assert.match(sheetRules(boardOf('bonus'))[2], /six crosses/);
  assert.match(boardRules(boardOf('sets')).join(' '), /crossed the same number in every color lane, that number is a set\. Each set scores 8 points at the end/);
  assert.match(scoringRules(boardOf('risky')).join(' '), /1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78\. .*minus 5.*fourth penalty or two colors are locked/);
  // A retuned board reads right with no wording change.
  const b = { ...boardOf('risky'), marksBeforeLast: 4, maxPenalties: 3, locksToEnd: 3 };
  assert.match(sheetRules(b)[2], /four crosses/);
  assert.match(scoringRules(b)[2], /third penalty or three colors are locked/);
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
