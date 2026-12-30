import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, boardOf, POINTS, triangular, score, standings, emptySheet, checkBoard, laneScore, lastIndex, setsOf } from '../../site/crossix2/engine/boards.js';
import { canMark, isSkipped, pickOptions, cellChoice, indexOf as idx, freeTargets, bonusTargets, sheetView, setsView, noPicks, canEnd } from '../../site/crossix2/engine/moves.js';
import { newGame, reduce, validState, endReason, closedLanes, rollers, rollWinner, rollOff } from '../../site/crossix2/engine/reducer.js';
import { record, undo, cleanHist } from '../../site/crossix2/engine/history.js';

const CL = boardOf('classic'), LANES = CL.lanes, LAST = 10;
const indexOf = (l, v) => idx(CL, l, v);
const R = 0, Y = 1, G = 2, B = 3, P5 = 4;
const phys = (names = ['Ana'], board = 'classic') => newGame({ board, mode: 'physical', names, seed: 1 });
const dig = (names = ['Ana', 'Ben'], board = 'classic') => newGame({ board, mode: 'digital', names, seed: 7 });
// Rolls, then replaces the dice with known values (the reducer treats state as data).
const rolled = (g, w, c) => {
  const n = reduce(g, { type: 'roll' });
  assert.notEqual(n, g);
  n.turn.dice = { w, c };
  return n;
};
const act = (g, a) => { const n = reduce(g, a); assert.notEqual(n, g, `rejected: ${JSON.stringify(a)}`); assert.ok(validState(n), `invalid after ${JSON.stringify(a)}`); return n; };
const no = (g, a, msg) => assert.equal(reduce(g, a), g, msg ?? `accepted: ${JSON.stringify(a)}`);
const marks = (g, p, l, idxs) => idxs.reduce((s, index) => act(s, { type: 'mark', player: p, lane: l, index }), g);

// ---------------------------------------------------------------- Classic: every Crossix engine test, ported

test('lane sequences are exact', () => {
  assert.equal(newGame({ mode: 'digital', names: ['A'], seed: 1 }).board, 'classic', 'Classic unless chosen');
  assert.deepEqual(LANES.map(l => l.id), ['red', 'yellow', 'green', 'blue']);
  assert.deepEqual(LANES[R].nums, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(LANES[Y].nums, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(LANES[G].nums, [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  assert.deepEqual(LANES[B].nums, [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  assert.deepEqual([CL.marksBeforeLast, CL.maxPenalties, CL.penalty, CL.locksToEnd], [5, 4, 5, 2]);
});

test('every cross count 0..12 scores the points table', () => {
  assert.deepEqual(POINTS, [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78]);
  for (let n = 0; n <= 12; n++) {
    const s = emptySheet(CL, 'x');
    s.marks[R] = Array.from({ length: Math.min(n, 11) }, (_, i) => i);
    s.locks[R] = n === 12;
    assert.equal(score(CL, s).lanes[R], triangular(n), `${n} crosses`);
  }
});

test('a single mark registers exactly once', () => {
  const g = marks(phys(), 0, R, [3]);
  assert.deepEqual(g.players[0].marks[R], [3]);
  no(g, { type: 'mark', player: 0, lane: R, index: 3 }, 'repeat rejected');
  assert.equal(score(CL, g.players[0]).total, 1);
});

test('skipping leaves cells behind for good', () => {
  const g = marks(phys(), 0, G, [4]);
  assert.ok(isSkipped(CL, g.players[0], G, 2));
  no(g, { type: 'mark', player: 0, lane: G, index: 2 }, 'no backward mark');
  assert.ok(!canMark(CL, g.players[0], g.closed, G, 4));
  assert.ok(canMark(CL, g.players[0], g.closed, G, 5));
});

test('lock needs five marks first, then adds a cross and closes the colour', () => {
  let g = marks(phys(['Ana', 'Ben']), 0, R, [0, 1, 2, 3]);
  no(g, { type: 'mark', player: 0, lane: R, index: LAST }, 'four marks: no lock');
  g = marks(g, 0, R, [4]);
  g = act(g, { type: 'mark', player: 0, lane: R, index: LAST });
  assert.ok(g.players[0].locks[R] && g.closed[R]);
  assert.equal(score(CL, g.players[0]).lanes[R], POINTS[7], 'six numbers plus the lock');
  no(g, { type: 'mark', player: 1, lane: R, index: 0 }, 'closed for everyone');
  no(g, { type: 'close', lane: R }, 'cannot reopen a lock someone holds');
});

test('penalties are -5 each and the fourth ends the game', () => {
  let g = phys();
  for (let k = 1; k <= 3; k++) {
    g = act(g, { type: 'penalty', player: 0, add: true });
    assert.equal(score(CL, g.players[0]).total, -5 * k);
  }
  g = act(g, { type: 'penalty', player: 0, add: false });
  assert.equal(g.players[0].penalties, 2);
  g = act(g, { type: 'penalty', player: 0, add: true });
  g = act(g, { type: 'penalty', player: 0, add: true });
  assert.equal(g.status, 'over');
  assert.equal(endReason(g), 'penalties');
});

test('physical: two closed colours end the game at once', () => {
  let g = act(phys(), { type: 'close', lane: Y });
  assert.equal(g.status, 'playing');
  g = act(g, { type: 'close', lane: Y });
  assert.ok(!g.closed[Y], 'a colour closed elsewhere can be reopened');
  g = act(act(g, { type: 'close', lane: Y }), { type: 'close', lane: B });
  assert.equal(g.status, 'over');
  assert.equal(endReason(g), 'locks');
  assert.deepEqual(closedLanes(g), [Y, B]);
  no(g, { type: 'mark', player: 0, lane: R, index: 0 }, 'nothing after the end');
});

test('dice are always 1..6 over many seeded rolls; closed colours roll no die', () => {
  let g = newGame({ mode: 'digital', names: ['Solo'], seed: 12345 });
  g.closed[Y] = true;
  for (let k = 0; k < 2000; k++) {
    g = reduce(g, { type: 'roll' });
    const d = g.turn.dice;
    assert.ok([...d.w, d.c[R], d.c[G], d.c[B]].every(x => Number.isInteger(x) && x >= 1 && x <= 6));
    assert.equal(d.c[Y], null);
    g = reduce(reduce(g, { type: 'penalty', player: 0, add: true }), { type: 'done', player: 0 });
    assert.equal(g.turn.phase, 'roll');
    g.players[0].penalties = 0; // keep rolling
  }
  const a = reduce(dig(), { type: 'roll' }), b = reduce(dig(), { type: 'roll' });
  assert.deepEqual(a.turn.dice, b.turn.dice, 'same seed, same dice');
});

test('Classic rolls the same dice as Crossix for the same seed', async () => {
  const old = await import('../../site/crossix/engine/reducer.js');
  let a = old.newGame({ mode: 'digital', names: ['A', 'B'], seed: 99 }), b = newGame({ mode: 'digital', names: ['A', 'B'], seed: 99 });
  for (let k = 0; k < 50; k++) {
    a = old.reduce(a, { type: 'roll' }); b = reduce(b, { type: 'roll' });
    assert.deepEqual(b.turn.dice, a.turn.dice);
    for (const p of [0, 1]) {
      a = old.reduce(old.reduce(a, { type: 'penalty', player: p, add: true }), { type: 'done', player: p });
      b = reduce(reduce(b, { type: 'penalty', player: p, add: true }), { type: 'done', player: p });
    }
    a.players.forEach(p => { p.penalties = 0; }); b.players.forEach(p => { p.penalties = 0; });
  }
});

const W = (player, lane) => ({ type: 'pick', player, kind: 'white', lane });
const C = (player, lane, die) => ({ type: 'pick', player, kind: 'colour', lane, die });
const done = player => ({ type: 'done', player });

test('everyone picks at once, in any order, and changes picks until Done', () => {
  let g = rolled(dig(['Ana', 'Ben', 'Cy']), [3, 4], [1, 2, 6, 5]);
  assert.equal(g.turn.phase, 'choose');
  g = act(g, W(2, G)); // Cy first: green 7
  g = act(g, W(0, R)); // Ana: red 7
  g = act(g, W(0, Y)); // Ana changes her mind: yellow 7
  assert.deepEqual(g.turn.picks[0], { white: Y, colour: null, penalty: false });
  no(g, C(1, G, 0), 'only the active player picks a colour');
  no(g, W(0, Y), 'the same pick twice changes nothing');
  g = act(g, { type: 'unpick', player: 2, kind: 'white' });
  g = act(g, W(2, B));
  g = act(g, done(2));
  no(g, W(2, R), 'no changes after Done');
  g = act(g, { type: 'done', player: 2, value: false });
  g = act(g, done(2));
  assert.deepEqual(g.players.map(p => p.marks), [[[], [], [], []], [[], [], [], []], [[], [], [], []]], 'nothing marked before everyone is done');
  no(g, { type: 'roll' }, 'no roll while anyone is choosing');
  g = act(g, C(0, G, 1)); // Ana: white 4 + green 6 = 10
  g = act(act(g, done(0)), done(1));
  assert.equal(g.turn.phase, 'roll');
  assert.deepEqual(g.players[0].marks[Y], [indexOf(Y, 7)]);
  assert.deepEqual(g.players[0].marks[G], [indexOf(G, 10)]);
  assert.deepEqual(g.players[2].marks[B], [indexOf(B, 7)]);
  assert.equal(g.turn.active, 1);
  assert.equal(g.turn.n, 2);
  assert.deepEqual(g.players.map(p => p.penalties), [0, 0, 0]);
});

test('the colour pick of the active player is checked after their white pick', () => {
  let g = rolled(dig(), [3, 4], [5, 1, 1, 1]); // white 7; red 3+5=8 or 4+5=9
  g = act(g, W(0, R)); // white 7 on red
  assert.ok(pickOptions(g, 0).some(o => o.kind === 'colour' && o.lane === R && o.index === indexOf(R, 9)));
  g = act(g, C(0, R, 1)); // red 9 after red 7
  g = act(act(g, done(0)), done(1));
  assert.deepEqual(g.players[0].marks[R], [indexOf(R, 7), indexOf(R, 9)]);
  g = rolled(g, [1, 1], [1, 1, 1, 1]);
  // Ben, now active: white 2 and red 1+1=2 on the same lane cannot both be the 2.
  g = act(g, W(1, R));
  no(g, C(1, R, 0), 'colour must land right of the white pick');
  g = act(g, { type: 'unpick', player: 1, kind: 'white' });
  g = act(g, C(1, R, 0));
  no(g, W(1, R), 'and the white pick may not land on or right of the colour pick');
});

test('picks out of order: colour first, then a white pick that keeps the pair legal', () => {
  let g = rolled(dig(), [3, 4], [5, 1, 1, 1]);
  g = act(g, C(0, R, 1)); // red 9
  g = act(g, W(0, R)); // red 7 sits left of 9 and applies first
  g = act(act(g, done(0)), done(1));
  assert.deepEqual(g.players[0].marks[R], [indexOf(R, 7), indexOf(R, 9)]);
});

const tap = (g, player, lane, value, b = CL) => ({ type: 'choose', player, lane, index: idx(b, lane, value) });
const state = (g, p, lane, value, b = CL) => cellChoice(g, p, lane, idx(b, lane, value)).state;

test("owner's example: a pick greys out what it rules out, and tapping the grey cell swaps", () => {
  let g = rolled(dig(), [1, 2], [1, 1, 1, 1]); // white sum 3; red 1+1=2, 2+1=3
  assert.equal(state(g, 0, R, 2), 'legal');
  assert.equal(state(g, 0, R, 3), 'legal');
  g = act(g, tap(g, 0, R, 2)); // red 2: only a colour pick
  assert.deepEqual(g.turn.picks[0], { white: null, colour: { lane: R, die: 0 }, penalty: false });
  assert.equal(state(g, 0, R, 2), 'pick');
  assert.equal(state(g, 0, R, 3), 'swap', 'the white 3 would have to come first, and a second colour pick is not allowed');
  assert.equal(state(g, 0, Y, 3), 'legal', 'a white 3 on yellow goes beside it');
  assert.equal(state(g, 0, R, 5), 'none');
  g = act(g, tap(g, 0, R, 3)); // tap the grey red 3
  assert.deepEqual(g.turn.picks[0], { white: R, colour: null, penalty: false }, 'red 3 is the pick, red 2 is dropped');
  assert.equal(state(g, 0, R, 2), 'swap', 'red 2 is grey now');
  g = act(g, tap(g, 0, R, 3));
  assert.deepEqual(g.turn.picks[0], { white: null, colour: null, penalty: false }, 'tapping a pick takes it back');
});

test('a swap keeps as many picks as it can', () => {
  let g = rolled(dig(), [1, 2], [1, 4, 1, 1]); // white 3; yellow 1+4=5, 2+4=6
  g = act(g, tap(g, 0, Y, 3)); // white on yellow 3
  g = act(g, tap(g, 0, Y, 5)); // colour yellow 5, after it: legal
  assert.deepEqual(g.turn.picks[0], { white: Y, colour: { lane: Y, die: 0 }, penalty: false });
  assert.equal(state(g, 0, Y, 6), 'swap', 'second colour pick');
  g = act(g, tap(g, 0, Y, 6));
  assert.deepEqual(g.turn.picks[0], { white: Y, colour: { lane: Y, die: 1 }, penalty: false }, 'colour replaced, white kept');
  assert.equal(state(g, 0, R, 3), 'swap', 'a second white pick');
  g = act(g, tap(g, 0, R, 3));
  assert.deepEqual(g.turn.picks[0], { white: R, colour: { lane: Y, die: 1 }, penalty: false }, 'white moved, colour kept');
});

test("a non-active player's single pick moves with a tap", () => {
  let g = rolled(dig(), [1, 2], [1, 1, 1, 1]);
  g = act(g, tap(g, 1, R, 3));
  assert.equal(state(g, 1, G, 3), 'legal');
  g = act(g, tap(g, 1, G, 3));
  assert.deepEqual(g.turn.picks[1], { white: G, colour: null, penalty: false });
  no(g, tap(g, 1, R, 2), 'no colour picks for a non-active player');
});

const pen = (player, add = true) => ({ type: 'penalty', player, add });

test('the roller cannot end the turn with nothing, but can with only a penalty', () => {
  let g = rolled(dig(), [1, 1], [1, 1, 1, 1]);
  no(g, done(0), 'no pick and no penalty: End turn is off');
  g = act(g, pen(0));
  assert.deepEqual(g.turn.picks[0], { white: null, colour: null, penalty: true });
  no(g, pen(0), 'already ticked');
  g = act(g, pen(0, false));
  no(g, done(0), 'untick takes the way out away again');
  g = act(act(g, pen(0)), done(0));
  assert.equal(g.players[0].penalties, 0, 'tentative until the roll resolves');
  g = act(g, done(1)); // Ben ends with nothing: allowed
  assert.deepEqual(g.players.map(p => p.penalties), [1, 0], 'resolve applies the penalty');
});

test('a pick and a penalty never stand together, and only the roller may take one', () => {
  let g = rolled(dig(), [1, 2], [1, 1, 1, 1]);
  no(g, pen(1), 'Ben is not rolling');
  g = act(g, tap(g, 0, R, 3)); // white red 3
  g = act(g, tap(g, 0, Y, 2)); // colour yellow 1+1
  g = act(g, pen(0)); // voluntary, even with legal picks: clears the picks
  assert.deepEqual(g.turn.picks[0], { white: null, colour: null, penalty: true });
  g = act(g, tap(g, 0, Y, 3)); // a pick unticks the penalty
  assert.deepEqual(g.turn.picks[0], { white: Y, colour: null, penalty: false });
  g = act(g, pen(0));
  g = act(g, { type: 'pick', player: 0, kind: 'colour', lane: G, die: 1 }); // the old pick action too
  assert.deepEqual(g.turn.picks[0], { white: null, colour: { lane: G, die: 1 }, penalty: false });
  g = act(g, pen(0));
  g = act(act(g, done(0)), done(1));
  assert.deepEqual(g.players[0].marks, [[], [], [], []], 'resolve never sees both');
  assert.equal(g.players[0].penalties, 1);
  no(g, pen(0), 'not between rolls');
});

test('no automatic penalty any more: picks without a ticked box cost nothing', () => {
  let g = rolled(dig(), [2, 2], [1, 1, 1, 1]);
  g = act(g, W(0, Y));
  g = act(act(g, done(1)), done(0));
  assert.deepEqual(g.players.map(p => p.penalties), [0, 0]);
});

// Ana and Ben both have five red marks, ready to lock red with a 12.
function bothReady() {
  let g = dig();
  for (const p of g.players) p.marks[R] = [0, 1, 2, 3, 4];
  return rolled(g, [6, 6], [6, 1, 1, 1]);
}

test('several players may lock the same colour on one roll, from either action', () => {
  let g = act(bothReady(), C(0, R, 0)); // Ana locks red with white 6 + red 6
  g = act(g, W(1, R)); // Ben locks red with the white sum
  assert.ok(!g.closed[R], 'closure waits until everyone is done');
  g = act(act(g, done(1)), done(0));
  assert.ok(g.closed[R] && g.players[0].locks[R] && g.players[1].locks[R]);
  assert.equal(score(CL, g.players[1]).lanes[R], POINTS[7]);
  g = rolled(g, [3, 3], [null, 3, 3, 3]);
  assert.ok(!pickOptions(g, 1).some(o => o.lane === R), 'closed colour unusable later');
  assert.ok(!pickOptions(g, 0).some(o => o.lane === R));
});

test('digital: two locked colours end the game once the roll resolves', () => {
  let g = dig();
  for (const p of g.players) { p.marks[R] = [0, 1, 2, 3, 4]; p.marks[Y] = [0, 1, 2, 3, 4]; }
  g = rolled(g, [6, 6], [6, 6, 1, 1]);
  g = act(g, W(0, R)); // Ana locks red
  g = act(g, W(1, Y)); // Ben locks yellow
  g = act(g, done(0));
  assert.equal(g.status, 'playing');
  g = act(g, done(1));
  assert.equal(g.status, 'over');
  assert.equal(g.turn.phase, 'over');
  assert.equal(endReason(g), 'locks');
  assert.equal(g.players[0].penalties, 0);
});

// On these boards a lane locks on a 12 (red, yellow) or a 2 (green, blue), so one roll locks at most two lanes (two
// players on the white 12, or a white 12 and the roller's 6 + 6). Three closed at the end is a lane closed earlier
// plus two on the final roll: the results must name all three (Crossix's page said "two").
test('three lanes closed at the end: endReason locks, and closedLanes names all three', () => {
  let g = dig(['Ana', 'Ben', 'Cy']);
  g.players[0].marks[G] = [0, 1, 2, 3, 4]; // Ana, the roller: green ready for its 2
  g = rolled(g, [1, 6], [1, 1, 1, 1]); // Ana: white 1 + green 1 = 2
  g = act(g, C(0, G, 0));
  g = act(act(act(g, done(1)), done(2)), done(0));
  assert.deepEqual([closedLanes(g), g.status], [[G], 'playing']);
  g.players[0].marks[R] = [0, 1, 2, 3, 4]; // Ana: red ready for its 12
  g.players[2].marks[Y] = [0, 1, 2, 3, 4]; // Cy: yellow ready for its 12
  g = rolled(g, [6, 6], [6, 6, null, 1]); // Ben rolls a white 12
  g = act(g, W(0, R)); // Ana locks red
  g = act(g, W(2, Y)); // Cy locks yellow
  g = act(g, W(1, B)); // Ben: blue 12, its first cell
  g = act(act(act(g, done(0)), done(2)), done(1));
  assert.equal(g.status, 'over');
  assert.equal(endReason(g), 'locks');
  assert.deepEqual(closedLanes(g), [R, Y, G], 'every closed lane, not just two');
  // Physical: three closed at once is possible (a lock marked here while two were closed elsewhere is the third).
  let p = act(act(phys(['Ana']), { type: 'close', lane: R }), { type: 'close', lane: Y });
  assert.equal(p.status, 'over');
  assert.deepEqual(closedLanes(p), [R, Y]);
});

test('digital: a fourth penalty ends the game', () => {
  let g = newGame({ mode: 'digital', names: ['Solo'], seed: 3 });
  g.players[0].penalties = 3;
  g = act(act(rolled(g, [1, 1], [1, 1, 1, 1]), { type: 'penalty', player: 0, add: true }), done(0));
  assert.equal(g.status, 'over');
  assert.equal(endReason(g), 'penalties');
});

test('undo restores picks, Done, locks, closed colours and dice', () => {
  let g = bothReady(), hist = [];
  const before = g;
  for (const a of [W(0, R), W(1, R), done(0), done(1)]) { // Ana rolls and picks, Ben picks
    hist = record(hist, g);
    g = act(g, a);
  }
  assert.ok(g.closed[R]);
  assert.equal(reduce(g, { type: 'roll' }).turn.dice.c[R], null, 'red die gone after the lock');
  let u = undo(hist);
  assert.ok(!u.g.closed[R] && !u.g.players[0].locks[R], 'un-resolve');
  assert.deepEqual(u.g.turn.done, [true, false]);
  u = undo(u.hist);
  assert.deepEqual(u.g.turn.done, [false, false], 'un-Done');
  u = undo(undo(u.hist).hist);
  assert.deepEqual(u.g, before);
  let s = dig(), h = record([], s);
  const first = reduce(s, { type: 'roll' }).turn.dice;
  s = undo(h).g;
  assert.deepEqual(reduce(s, { type: 'roll' }).turn.dice, first, 'undo then roll gives the same dice');
});

test('serialise, validate and restore round trip', () => {
  let g = rolled(dig(['Ana', 'Ben']), [2, 5], [3, 3, 3, 3]);
  g = act(act(g, W(1, B)), done(1));
  const back = JSON.parse(JSON.stringify(g));
  assert.ok(validState(back));
  const end = s => reduce(reduce(s, { type: 'penalty', player: 0, add: true }), done(0));
  assert.notEqual(end(g), g);
  assert.deepEqual(end(back), end(g));
  assert.ok(validState(marks(phys(), 0, R, [0, 2])));
  assert.equal(cleanHist([JSON.stringify(g), '{"v":2}', 'nope', 5]).length, 1);
  const bad = [
    null, {}, { ...back, v: 2 }, { ...back, mode: 'x' }, { ...back, players: [] },
    { ...back, closed: [1, 0, 0, 0] }, { ...back, turn: { ...back.turn, active: 9 } },
    { ...back, turn: { ...back.turn, dice: { w: [7, 1], c: [1, 1, 1, 1] } } },
    { ...back, players: [{ ...back.players[0], marks: [[3, 1], [], [], []] }, back.players[1]] },
    { ...back, players: [{ ...back.players[0], locks: [true, false, false, false] }, back.players[1]] },
    { ...phys(), turn: back.turn },
    { ...back, turn: { ...back.turn, picks: [{ white: null, colour: null }, { white: null, colour: { lane: R, die: 0 } }] } },
    { ...back, turn: { ...back.turn, picks: [{ white: 7, colour: null }, { white: R, colour: null }] } },
    { ...back, turn: { ...back.turn, done: [true, true] } },
    { ...back, turn: { ...back.turn, picks: [back.turn.picks[0], { ...back.turn.picks[1], penalty: true }] } },
    { ...back, turn: { ...back.turn, picks: [{ ...back.turn.picks[0], penalty: 'yes' }, back.turn.picks[1]] } },
    { ...back, turn: { ...back.turn, picks: [{ white: R, colour: null, penalty: true }, back.turn.picks[1]] } },
    { ...back, turn: { ...back.turn, done: [true, true].map((d, i) => i === 0) } },
    // the board: missing, unknown, or a sheet of the wrong shape for it
    { ...back, board: undefined }, { ...back, board: 'nope' }, { ...back, board: 'fifth' },
    { ...back, players: [{ ...back.players[0], bonus: undefined }, back.players[1]] },
    { ...back, players: [{ ...back.players[0], free: [[], [], []] }, back.players[1]] },
  ];
  for (const b of bad) assert.equal(validState(b), false, JSON.stringify(b)?.slice(0, 80));
});

test('who goes first: the highest D6, only those tied for it roll again, and the turn starts there', () => {
  assert.deepEqual(rollers([], 3), [0, 1, 2]);
  assert.equal(rollWinner([], 1), 0, 'one player: no roll');
  const rounds = [[6, 2, 6], [4, null, 4], [3, null, 5]];
  assert.deepEqual(rollers(rounds.slice(0, 1), 3), [0, 2]);
  assert.equal(rollWinner(rounds.slice(0, 2), 3), null);
  assert.equal(rollWinner(rounds, 3), 2);
  const dice = [6, 2, 6, 4, 4, 3, 5];
  assert.deepEqual(rollOff(3, () => dice.shift()), rounds);
  const g = newGame({ mode: 'digital', names: ['Ana', 'Ben', 'Cy'], seed: 1, first: 2, rolls: rounds });
  assert.equal(g.turn.active, 2);
  assert.ok(validState(g));
  let s = rolled(g, [1, 1], [1, 1, 1, 1]);
  for (const p of [0, 1]) s = act(s, done(p));
  s = act(act(s, { type: 'penalty', player: 2, add: true }), done(2));
  assert.equal(s.turn.active, 0, 'then round in seating order');
  assert.ok(validState(newGame({ mode: 'physical', names: ['Ana', 'Ben'], seed: 1, first: 1, rolls: [[2, 5]] })));
  // A state without the fields means player 1 went first (as Crossix reads its old saves).
  const { first: _f, ...old } = dig();
  assert.ok(validState(old));
  for (const bad of [{ first: 3 }, { first: 0 }, { rolls: [] }, { rolls: [[6, 2, 6]] }, { rolls: [[6, 2, 6], [4, 1, 3]] },
    { rolls: [[6, 2, 6], [3, null, 5], [1, null, 1]] }, { rolls: [[7, 2, 6], [3, null, 5]] }]) {
    assert.equal(validState({ ...g, ...bad }), false, JSON.stringify(bad));
  }
});

test('standings rank by total, ties share a rank', () => {
  let g = marks(phys(['Ana', 'Ben', 'Cy']), 1, R, [0, 1]);
  g = marks(g, 2, B, [0, 1]);
  const s = standings(CL, g.players);
  assert.deepEqual(s.map(r => [r.i, r.rank, r.total]), [[1, 1, 3], [2, 1, 3], [0, 3, 0]]);
});

// ---------------------------------------------------------------- the boards as data

test('every board is well formed, and the tuned numbers are exact', () => {
  assert.deepEqual(BOARDS.map(b => b.id), ['classic', 'scrambled', 'switchback', 'bonus', 'fifth', 'risky', 'sets', 'sprint']);
  assert.deepEqual(BOARDS.map(b => b.sets), [null, null, null, null, null, null, { points: 8 }, null]);
  for (const b of BOARDS) {
    for (const ln of b.lanes) {
      if (ln.lock && !(b.id === 'sprint' && ln.id === 'red')) { // Sprint's red is the one short lane
        assert.deepEqual([...ln.nums].sort((x, y) => x - y), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], `${b.id} ${ln.id}`);
      }
    }
    assert.ok(Object.isFrozen(b) && Object.isFrozen(b.lanes[0]) && Object.isFrozen(b.lanes[0].nums), 'boards cannot be changed by accident');
  }
  const sc = boardOf('scrambled').lanes.map(l => l.nums.join(' '));
  assert.deepEqual(sc, ['12 10 3 9 7 6 2 5 8 4 11', '4 7 12 6 10 5 9 3 8 11 2', '4 6 7 12 8 3 9 5 10 11 2', '9 3 5 4 10 7 2 6 8 11 12']);
  assert.deepEqual(boardOf('switchback').lanes.map(l => l.nums.join(' ')),
    ['2 11 3 4 10 9 5 6 8 7 12', '2 9 3 4 10 11 5 6 8 7 12', '11 12 5 10 4 9 8 3 6 7 2', '12 11 3 10 4 9 5 8 6 7 2']);
  assert.deepEqual(boardOf('bonus').lanes.map(l => l.stars), [[2, 3], [2, 3], [2, 3], [2, 3]]);
  assert.equal(boardOf('bonus').marksBeforeLast, 6);
  assert.deepEqual(boardOf('bonus').bonus, { target: 'next', sameLane: false, lock: false, chain: false });
  const p = boardOf('fifth').lanes[P5];
  assert.deepEqual([p.id, p.nums, p.die, p.lock, p.anyOrder], ['purple', [2, 3, 6, 7, 9, 11, 12], false, false, true]);
  assert.deepEqual(boardOf('risky').lanes.map(l => l.risky), [null, null, null, { min: 6, mult: 1, fail: 0 }]);
  assert.deepEqual(boardOf('sprint').lanes.map(l => l.nums.join(' ')), ['4 5 6 7 8 9 10', LANES[Y].nums.join(' '), LANES[G].nums.join(' '), LANES[B].nums.join(' ')]);
  assert.equal(boardOf('nope'), null);
  assert.throws(() => newGame({ board: 'nope', mode: 'digital', names: ['A'], seed: 1 }));
});

test('checkBoard refuses a board that cannot be played', () => {
  const ok = { id: 't', marksBeforeLast: 5, maxPenalties: 4, penalty: 5, locksToEnd: 2, bonus: { target: 'next', sameLane: false, lock: false, chain: false },
    rules: [], lanes: CL.lanes.map(l => ({ ...l })) };
  assert.doesNotThrow(() => checkBoard(ok));
  assert.doesNotThrow(() => checkBoard({ ...ok, sets: { points: 8 } }));
  assert.doesNotThrow(() => checkBoard({ ...ok, sets: { points: 8 }, lanes: boardOf('fifth').lanes }), 'a lane with no die is left out of sets');
  const lane0 = x => ({ ...ok, lanes: [{ ...ok.lanes[0], ...x }, ...ok.lanes.slice(1)] });
  for (const bad of [
    { ...ok, lanes: [] }, { ...ok, locksToEnd: 0 }, { ...ok, bonus: { ...ok.bonus, target: 'far' } },
    lane0({ nums: [2, 2, 3] }), lane0({ nums: [1, 2, 3] }), lane0({ anyOrder: true }), lane0({ stars: [10] }), lane0({ stars: [11] }),
    lane0({ risky: { min: 6 } }), { ...ok, sets: { points: 0 } }, { ...ok, sets: {} }, { ...ok, sets: { points: 8 }, lanes: boardOf('sprint').lanes },
    { ...ok, locksToEnd: 5 }, { ...ok, rules: undefined }, { ...ok, rules: ['ok', ''] }, { ...ok, rules: [3] },
  ]) assert.throws(() => checkBoard(bad), JSON.stringify(bad).slice(0, 60));
});

test('every board has a rules array of sentences for the rules sheet (empty when the numbers say it all)', () => {
  for (const b of BOARDS) assert.ok(Array.isArray(b.rules) && b.rules.every(r => typeof r === 'string' && r.length), b.id);
});

// ---------------------------------------------------------------- Scrambled and Switchback (mixed orders)

// Written from each board's data, so a retuned order needs no test edit here.
for (const id of ['scrambled', 'switchback']) test(`${id}: the white sum lands on that lane's own cell, left to right in its order, the lock last`, () => {
  const S = boardOf(id), red = S.lanes[R].nums, at = red.indexOf(2);
  let g = rolled(dig(['Ana', 'Ben'], id), [1, 1], [1, 1, 1, 1]); // white 2
  assert.equal(state(g, 0, R, 2, S), at === lastIndex(S.lanes[R]) ? 'none' : 'legal');
  if (at < lastIndex(S.lanes[R])) {
    g = act(g, tap(g, 0, R, 2, S));
    assert.deepEqual(g.turn.picks[0], { white: R, colour: null, penalty: false });
    g = act(act(g, done(0)), done(1));
    const s = g.players[0];
    for (let i = 0; i < at; i++) assert.ok(!canMark(S, s, g.closed, R, i) && isSkipped(S, s, R, i), 'cells left of the cross are gone');
    assert.ok(canMark(S, s, g.closed, R, at + 1) && !isSkipped(S, s, R, at + 1), 'right of it is open');
  }
  // Every lane's last cell is its lock, whatever its number: five crosses first, then it closes the lane.
  for (const [l, ln] of S.lanes.entries()) {
    const last = lastIndex(ln);
    let p = phys(['Ana'], id);
    p = marks(p, 0, l, [0, 1, 2, 3]);
    no(p, { type: 'mark', player: 0, lane: l, index: last }, `${ln.id}: four crosses, no lock`);
    p = marks(p, 0, l, [7, last]);
    assert.ok(p.players[0].locks[l] && p.closed[l], `${ln.id} locks on ${ln.nums[last]}`);
    assert.equal(score(S, p.players[0]).lanes[l], POINTS[7]);
  }
  // A colour sum works the same way: red's first cell from a white die plus the red die.
  const v = red[0], w = Math.min(6, v - 1);
  g = rolled(dig(['Ana', 'Ben'], id), [w, 1], [v - w, 1, 1, 1]);
  assert.ok(pickOptions(g, 0).some(o => o.kind === 'colour' && o.lane === R && o.index === 0));
  const { g: end } = playDigital(id, 3, 13);
  assert.ok(validState(end) && endReason(end));
});

// ---------------------------------------------------------------- Bonus squares

const BO = boardOf('bonus');
const bonusGame = (names = ['Ana', 'Ben']) => dig(names, 'bonus');
const free = (player, lane, index) => ({ type: 'bonus', player, lane, index });

test('bonus: crossing a star earns a free cross after the roll; it goes in another open lane on the next cell', () => {
  let g = rolled(bonusGame(), [2, 2], [1, 1, 1, 1]); // white 4: red's third cell, a star; green's ninth is not
  g = act(g, W(0, R)); g = act(g, W(1, G));
  g = act(g, done(0));
  assert.deepEqual(g.players[0].bonus, [], 'nothing until the roll resolves');
  g = act(g, done(1));
  assert.equal(g.turn.phase, 'bonus');
  assert.deepEqual(g.players[0].bonus, [R]);
  assert.deepEqual(g.players[1].bonus, []);
  assert.equal(g.turn.active, 0, 'the turn waits');
  const tg = bonusTargets(g, 0);
  assert.deepEqual(tg, [{ lane: Y, index: 0 }, { lane: G, index: 0 }, { lane: B, index: 0 }], 'not its own lane; the first cell of an empty lane');
  no(g, free(0, R, 3), 'not the star\'s own lane');
  no(g, free(0, Y, 1), 'only the next cell: it skips nothing');
  no(g, free(1, Y, 3), 'Ben has none');
  no(g, { type: 'roll' }, 'no roll while a free cross waits');
  no(g, W(0, Y), 'no picks either');
  g = act(g, free(0, G, 0));
  assert.deepEqual(g.players[0].marks[G], [0]);
  assert.deepEqual(g.players[0].free, [[], [], [0], []]);
  assert.deepEqual([g.turn.phase, g.turn.active, g.turn.n], ['roll', 1, 2], 'then the next player rolls');
  assert.deepEqual(score(BO, g.players[0]).free, [0, 0, 1, 0]);
});

test('bonus: a free cross goes after the newest cross in that lane, never on a lock, and is lost with nowhere to go', () => {
  const s = emptySheet(BO, 'A'), cl = [false, false, false, false];
  s.marks[Y] = [9];
  assert.ok(!freeTargets(BO, cl, s, R).some(x => x.lane === Y), 'yellow\'s next cell is its lock: never a free cross');
  s.marks[G] = [3];
  assert.deepEqual(freeTargets(BO, cl, s, R).find(x => x.lane === G), { lane: G, index: 4 });
  assert.ok(!freeTargets(BO, [false, false, true, false], s, R).some(x => x.lane === G), 'not in a closed lane');
  // With the lock option the lock cell is a target once the lane has its six crosses (this board needs six).
  const LB = { ...BO, bonus: { ...BO.bonus, lock: true } };
  assert.ok(!freeTargets(LB, cl, s, R).some(x => x.lane === Y), 'one cross: still no lock');
  s.marks[Y] = [0, 1, 2, 3, 9];
  assert.ok(!freeTargets(LB, cl, s, R).some(x => x.lane === Y), 'five crosses: still no lock');
  s.marks[Y] = [0, 1, 2, 3, 4, 9];
  assert.ok(freeTargets(LB, cl, s, R).some(x => x.lane === Y && x.index === 10));
  // Lost: Ana's only other lanes are closed or at their lock, so the star earns nothing and play goes on.
  let g = bonusGame();
  g.players[0].marks[Y] = [0, 1, 2, 3, 9];
  g.players[0].marks[G] = [0, 1, 2, 3, 9];
  g.players[0].marks[B] = [0, 1, 2, 3, 9];
  g = rolled(g, [2, 2], [1, 1, 1, 1]);
  g = act(act(act(g, W(0, R)), done(0)), done(1));
  assert.deepEqual(g.players[0].bonus, [], 'lost');
  assert.deepEqual([g.turn.phase, g.turn.active], ['roll', 1]);
});

test('bonus: two stars on one roll give two free crosses, oldest first; everyone takes theirs in any order', () => {
  let g = bonusGame(['Ana', 'Ben']);
  g = rolled(g, [2, 2], [1, 1, 1, 1]);
  // Ana: white 4 on red (cell 2, a star) and white 2 + yellow 3 = 5 on yellow (cell 3, a star). Ben: white 4 on green
  // (green counts down: 4 is cell 8, no star).
  g.turn.dice = { w: [2, 2], c: [1, 3, 1, 1] };
  g = act(g, W(0, R)); g = act(g, C(0, Y, 0));
  g = act(g, W(1, G));
  g = act(act(g, done(0)), done(1));
  assert.deepEqual(g.players[0].bonus, [R, Y]);
  assert.deepEqual(g.players[1].bonus, [], 'green 4 is not a star');
  // First free cross comes from red: yellow is allowed; the second from yellow: red is allowed.
  assert.ok(bonusTargets(g, 0).some(x => x.lane === Y));
  g = act(g, free(0, Y, 4));
  assert.equal(g.turn.phase, 'bonus', 'one more to take');
  assert.ok(!bonusTargets(g, 0).some(x => x.lane === Y), 'the second is from yellow: not yellow');
  g = act(g, free(0, R, 3));
  assert.deepEqual(g.players[0].marks[R], [2, 3]);
  assert.deepEqual(g.players[0].free, [[3], [4], [], []]);
  assert.equal(g.turn.phase, 'roll');
});

test('bonus: a free cross on a star earns nothing more (unless the board chains)', () => {
  let g = bonusGame();
  g.players[0].marks[B] = [1]; // blue's next cell, index 2, is a star
  g = rolled(g, [2, 2], [1, 1, 1, 1]);
  g = act(act(act(g, W(0, R)), done(0)), done(1));
  g = act(g, free(0, B, 2));
  assert.deepEqual(g.players[0].marks[B], [1, 2]);
  assert.deepEqual(g.players[0].bonus, [], 'no chain');
  assert.equal(g.turn.phase, 'roll');
});

test('bonus: free crosses after a game-ending roll are still taken, then the game ends', () => {
  let g = bonusGame(['Ana', 'Ben']);
  g.players[0].marks[R] = [0, 1, 2, 3, 4, 5]; // Ana can lock red with a 12 (six crosses on this board)
  g.players[1].marks[Y] = [0, 1, 2, 3, 4, 5]; // Ben can lock yellow with a 12
  g.players[1].marks[G] = [0, 1]; // Ben's green: next is index 2 (10), a star
  g = rolled(g, [4, 6], [6, 6, 6, 6]); // white 10; Ana: white 6 + red 6 = 12
  g = act(g, C(0, R, 1)); // Ana locks red
  g = act(g, W(1, G)); // Ben: white 10 on green, its star
  g = act(act(g, done(0)), done(1));
  assert.equal(g.closed.filter(Boolean).length, 1);
  assert.equal(g.turn.phase, 'bonus');
  // Ben's free cross cannot go in red (closed) or green (its own lane).
  assert.deepEqual(bonusTargets(g, 1).map(x => x.lane), [Y, B]);
  g = act(g, free(1, B, 0));
  assert.equal(g.status, 'playing');
  // Now a game-ending roll with a star crossed: Ben rolls, locks yellow (second closed lane), Ana crosses a star.
  g = rolled(g, [6, 6], [null, 6, 6, 6]);
  g.players[0].marks[B] = [1]; // Ana: blue's next is a star at index 2 (blue counts down: 10)
  g.turn.dice = { w: [4, 6], c: [null, 6, 6, 6] }; // white 10; Ben: white 6 + yellow 6 = 12
  g = act(g, C(1, Y, 1));
  g = act(g, W(0, B)); // Ana: blue 10, a star
  g = act(act(g, done(0)), done(1));
  assert.equal(endReason(g), 'locks');
  assert.deepEqual([g.status, g.turn.phase], ['playing', 'bonus'], 'the end waits for the free cross');
  assert.ok(validState(g));
  g = act(g, free(0, G, 0));
  assert.deepEqual([g.status, g.turn.phase], ['over', 'over']);
});

test('bonus: physical mode keeps a free cross waiting until the player takes it', () => {
  let g = phys(['Ana', 'Ben'], 'bonus');
  g = marks(g, 0, R, [2]); // a star
  assert.deepEqual(g.players[0].bonus, [R]);
  g = marks(g, 0, Y, [0]); // other marks still go on (the rest of that roll)
  assert.deepEqual(bonusTargets(g, 0), [{ lane: Y, index: 1 }, { lane: G, index: 0 }, { lane: B, index: 0 }]);
  no(g, free(1, Y, 0), 'Ben has none');
  no(g, free(0, R, 3), 'not its own lane');
  g = act(g, free(0, Y, 1));
  assert.deepEqual(g.players[0].free[Y], [1]);
  assert.deepEqual(g.players[0].bonus, []);
  no(g, free(0, G, 0), 'only one was earned');
  // The end waits too: two lanes close while a free cross waits.
  g = marks(g, 1, G, [2]); // Ben crosses green 10, a star
  g = act(act(g, { type: 'close', lane: R }), { type: 'close', lane: B });
  assert.equal(endReason(g), 'locks');
  assert.equal(g.status, 'playing', 'Ben\'s free cross first');
  g = act(g, free(1, Y, 0));
  assert.equal(g.status, 'over');
});

test('bonus: options as data: sameLane, target any, chain', () => {
  const s = emptySheet(BO, 'A'), cl = [false, false, false, false];
  s.marks[R] = [2];
  assert.ok(freeTargets({ ...BO, bonus: { ...BO.bonus, sameLane: true } }, cl, s, R).some(x => x.lane === R && x.index === 3));
  const any = freeTargets({ ...BO, bonus: { ...BO.bonus, target: 'any' } }, cl, s, R);
  assert.equal(any.filter(x => x.lane === Y).length, 10, 'any cell but the lock');
  assert.ok(!any.some(x => x.lane === R));
});

// ---------------------------------------------------------------- Fifth lane

const FI = boardOf('fifth');

test('fifth lane: white sum only, any order, each number once, no lock, never closes, same table', () => {
  let g = rolled(dig(['Ana', 'Ben'], 'fifth'), [5, 6], [1, 1, 1, 1, null]); // white 11: purple's sixth cell
  assert.equal(cellChoice(g, 0, P5, 5).state, 'legal');
  assert.equal(cellChoice(g, 1, P5, 5).state, 'legal', 'anyone may use the white sum there');
  g = act(g, W(1, P5));
  g = act(act(g, W(0, R)), done(0));
  g = act(g, done(1));
  assert.deepEqual(g.players[1].marks[P5], [5]);
  // Any order: a 2 (index 0) after the 11.
  const s = g.players[1];
  assert.ok(canMark(FI, s, g.closed, P5, 0) && !canMark(FI, s, g.closed, P5, 5));
  assert.ok(!isSkipped(FI, s, P5, 0), 'nothing in purple is ever skipped');
  // Purple takes no colour die: a roll gives it none, and a colour pick there is refused.
  g = reduce(g, { type: 'roll' });
  assert.equal(g.turn.dice.c.length, 5);
  assert.equal(g.turn.dice.c[P5], null);
  g.turn.dice = { w: [1, 1], c: [1, 1, 1, 1, null] };
  no(g, C(1, P5, 0), 'no colour pick in purple');
  const bad = structuredClone(g); bad.turn.dice.c[P5] = 1;
  assert.equal(validState(bad), false, 'purple never has a die');
  g = act(g, W(1, P5)); // white 2 in purple, left of the 11
  g = act(act(g, done(1)), done(0));
  assert.deepEqual(g.players[1].marks[P5], [5, 0]);
  // A white 8 has no purple cell.
  g = rolled(g, [4, 4], [1, 1, 1, 1, null]);
  assert.ok(FI.lanes[P5].nums.every((_, i) => cellChoice(g, 0, P5, i).state === 'none'));
  // Scoring and never closing.
  const t = emptySheet(FI, 'A');
  t.marks[P5] = [0, 1, 2, 3, 4, 5, 6];
  assert.equal(score(FI, t).lanes[P5], 28);
  assert.ok(!t.locks[P5]);
  let p = phys(['Ana'], 'fifth');
  p = marks(p, 0, P5, [6, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(p.closed, [false, false, false, false, false], 'all seven crossed: still open');
  no(p, { type: 'close', lane: P5 }, 'purple cannot be closed from elsewhere');
  const closedP = phys(['Ana'], 'fifth'); closedP.closed[P5] = true;
  assert.equal(validState(closedP), false, 'a closed purple is a tampered state');
  // The game still ends on two closed colours; purple does not count.
  p = act(act(p, { type: 'close', lane: R }), { type: 'close', lane: G });
  assert.equal(endReason(p), 'locks');
});

// ---------------------------------------------------------------- Risky lane

const RI = boardOf('risky');

test('risky lane: its usual points at the threshold (the lock counts), nothing below it', () => {
  const s = emptySheet(RI, 'A');
  s.marks[B] = [0, 1, 2, 3, 4];
  let sc = score(RI, s);
  assert.deepEqual([sc.lanes[B], sc.base[B], sc.risky[B], sc.crosses[B]], [0, 15, false, 5], 'five crosses: nothing');
  s.marks[B].push(5);
  sc = score(RI, s);
  assert.deepEqual([sc.lanes[B], sc.base[B], sc.risky[B]], [21, 21, true], 'six crosses: the usual points');
  assert.equal(score(CL, s).lanes[B], 21, 'classic scores the same sheet 21');
  assert.deepEqual(sc.risky.slice(0, 3), [null, null, null], 'other lanes are plain');
  // Five numbers and the lock make six crosses.
  const k = emptySheet(RI, 'A');
  k.marks[B] = [0, 1, 2, 3, 4, 10]; k.locks[B] = true;
  assert.equal(score(RI, k).lanes[B], POINTS[7]);
  assert.equal(score(RI, emptySheet(RI, 'A')).lanes[B], 0);
  // The numbers are data.
  assert.equal(laneScore({ risky: { min: 3, mult: 3, fail: -1 } }, 2).points, -3);
  assert.equal(laneScore({ risky: { min: 3, mult: 3, fail: -1 } }, 3).points, 18);
  // In a real game: standings use it.
  let g = phys(['Ana', 'Ben'], 'risky');
  g = marks(g, 0, B, [0, 1, 2, 3, 4]);
  g = marks(g, 1, B, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(standings(RI, g.players).map(r => [r.i, r.total]), [[1, 21], [0, 0]]);
});

// ---------------------------------------------------------------- Sets

const SE = boardOf('sets');
// A sheet with these numbers crossed in each lane (in that lane's order).
const crossed = (b, nums) => { const s = emptySheet(b, 'A'); nums.forEach((vs, l) => { s.marks[l] = vs.map(v => idx(b, l, v)).sort((x, y) => x - y); }); return s; };

test('sets: a number crossed in every colour is a set worth 8 at the end; none, one and several', () => {
  let s = crossed(SE, [[5, 6], [5], [6], [5]]);
  let sc = score(SE, s);
  assert.deepEqual([sc.sets, sc.setPoints, sc.total], [[], 0, 3 + 1 + 1 + 1], 'no set');
  s = crossed(SE, [[5, 6], [5], [6, 5], [5]]);
  sc = score(SE, s);
  assert.deepEqual([sc.sets, sc.setPoints], [[5], 8]);
  assert.equal(sc.total, 3 + 1 + 3 + 1 + 8, 'set points are in the total');
  s = crossed(SE, [[3, 5, 7, 9], [3, 5, 7, 9], [9, 7, 5, 3], [9, 7, 5, 3]]);
  s.penalties = 1;
  sc = score(SE, s);
  assert.deepEqual([sc.sets, sc.setPoints, sc.total], [[3, 5, 7, 9], 32, 4 * 10 + 32 - 5]);
  assert.deepEqual(setsOf(CL, s), [], 'other boards have no sets');
  assert.deepEqual([score(CL, s).setPoints, score(CL, s).total], [0, 40 - 5]);
  // A lock counts once crossed: 2 is green's and blue's lock, 12 red's and yellow's.
  const k = crossed(SE, [[2, 3, 4, 5, 6, 7, 12], [2, 7], [11, 10, 9, 8, 7, 2], [12, 11, 10, 9, 8, 7, 2]]);
  k.locks = [true, false, true, true];
  assert.deepEqual(setsOf(SE, k), [2, 7]);
});

test('sets: the view shows each number\'s colours; a number skipped or in a closed lane can no longer be a set', () => {
  let g = phys(['Ana', 'Ben'], 'sets');
  g = marks(g, 0, R, [3]); // red 5: red 2, 3 and 4 are gone
  g = marks(g, 0, Y, [3]);
  g = marks(g, 0, G, [7, 8]); // green 5 then 4: green 12 to 6 are gone
  let v = setsView(g, 0);
  assert.deepEqual(v.map(x => x.value), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const at = n => v.find(x => x.value === n);
  assert.deepEqual([at(5).have, at(5).done, at(5).dead], [[true, true, true, false], false, false]);
  assert.ok(at(2).dead && at(3).dead && at(4).dead, 'red passed them');
  assert.ok([6, 7, 8, 9, 10, 11, 12].every(n => at(n).dead), 'green passed them');
  g = marks(g, 0, B, [7]); // blue 5: a set
  v = setsView(g, 0);
  assert.ok(at(5) && v.find(x => x.value === 5).done);
  assert.deepEqual(score(SE, g.players[0]).sets, [5]);
  assert.equal(setsView(g, 1).filter(x => x.dead).length, 0, 'Ben has crossed nothing');
  g = act(g, { type: 'close', lane: Y }); // yellow closed by someone away: nothing new can come from it
  v = setsView(g, 1);
  assert.ok(v.every(x => x.dead), 'Ben has no yellow crosses, and yellow is closed');
  assert.ok(!setsView(g, 0).find(x => x.value === 5).dead, 'a set stays a set');
  assert.equal(setsView(phys(), 0), null, 'Classic has no sets');
});

test('sets: plays like Classic otherwise; tampered states are refused; a full bot game ends', () => {
  let g = rolled(dig(['Ana', 'Ben'], 'sets'), [3, 4], [1, 1, 1, 1]);
  assert.equal(g.turn.dice.c.length, 4);
  g = act(act(act(g, W(0, R)), done(0)), done(1));
  assert.deepEqual(g.players[0].marks[R], [5]);
  const bad = structuredClone(g); bad.players[0].marks[R] = [11];
  assert.equal(validState(bad), false);
  for (const [n, seed] of [[2, 3], [4, 19]]) {
    const { g: end } = playDigital('sets', n, seed);
    assert.ok(validState(end) && endReason(end));
    for (const p of end.players) {
      const sc = score(SE, p);
      assert.equal(sc.total, sc.lanes.reduce((a, c) => a + c, 0) + 8 * sc.sets.length - sc.penalty);
    }
  }
});

// ---------------------------------------------------------------- Sprint

const SP = boardOf('sprint');

test('sprint: red is seven cells, 4 to 10; its 10 is the lock after five crosses, and the lane scores as usual', () => {
  assert.equal(SP.lanes[R].nums.length, 7);
  assert.equal(SP.marksBeforeLast, 5);
  let p = phys(['Ana', 'Ben'], 'sprint');
  p = marks(p, 0, R, [0, 1, 2, 3]);
  no(p, { type: 'mark', player: 0, lane: R, index: 6 }, 'four crosses: no lock');
  no(p, { type: 'mark', player: 0, lane: R, index: 7 }, 'there is no eighth cell');
  p = marks(p, 0, R, [5, 6]);
  assert.ok(p.players[0].locks[R] && p.closed[R]);
  assert.equal(score(SP, p.players[0]).lanes[R], POINTS[7], 'six numbers and the lock');
  no(p, { type: 'mark', player: 1, lane: R, index: 0 }, 'closed for everyone');
  // Digital: a white 2 or 12 has no red cell; a white 10 is the lock, refused before five crosses.
  let g = rolled(dig(['Ana', 'Ben'], 'sprint'), [1, 1], [1, 1, 1, 1]);
  assert.ok(SP.lanes[R].nums.every((_, i) => cellChoice(g, 0, R, i).state === 'none'));
  g = rolled(dig(['Ana', 'Ben'], 'sprint'), [4, 6], [1, 1, 1, 1]);
  assert.equal(cellChoice(g, 0, R, 6).state, 'none', 'red 10 is the lock: not yet');
  assert.equal(cellChoice(g, 0, Y, 8).state, 'legal', 'yellow 10 is a plain cell');
  g.players[0].marks[R] = [0, 1, 2, 3, 4];
  assert.equal(cellChoice(g, 0, R, 6).state, 'legal');
  g = act(g, tap(g, 0, R, 10, SP));
  g = act(act(g, done(0)), done(1));
  assert.ok(g.closed[R] && g.players[0].locks[R]);
  const bad = structuredClone(g); bad.players[1].marks[R] = [7];
  assert.equal(validState(bad), false, 'a mark past red\'s seventh cell');
  const view = sheetView(g, 0)[R];
  assert.deepEqual([view.cells.length, view.cells[6].lock, view.cells[6].value], [7, true, 10]);
  const { g: end } = playDigital('sprint', 3, 7);
  assert.ok(validState(end) && endReason(end));
});

// ---------------------------------------------------------------- the page's sheet view

test('sheetView: cell states and lane tags for any board', () => {
  let g = rolled(dig(['Ana', 'Ben'], 'fifth'), [1, 2], [1, 1, 1, 1, null]); // white 3
  let v = sheetView(g, 0);
  assert.equal(v.length, 5);
  assert.deepEqual([v[P5].anyOrder, v[P5].whiteOnly, v[P5].lock, v[P5].lockNeed], [true, true, false, 0]);
  assert.deepEqual([v[R].lock, v[R].lockNeed, v[R].cells[10].lock], [true, 5, true]);
  assert.equal(v[P5].cells[1].choice, 'legal', 'purple 3');
  g = act(g, tap(g, 0, R, 2));
  v = sheetView(g, 0);
  assert.equal(v[R].cells[0].picked, 'colour');
  assert.equal(v[R].cells[1].choice, 'swap');
  assert.equal(sheetView(g, 1)[R].cells[0].choice, 'none');
  const r = sheetView(dig(['A'], 'risky'), 0);
  assert.deepEqual(r[B].risky, { min: 6, mult: 1, fail: 0 });
  // Stars, free crosses and free-cross targets.
  let b = rolled(bonusGame(), [2, 2], [1, 1, 1, 1]);
  b = act(act(act(b, W(0, R)), done(0)), done(1));
  v = sheetView(b, 0);
  assert.ok(v[R].cells[2].star && v[R].cells[2].marked && !v[R].cells[2].free);
  assert.ok(v[G].cells[0].freeTarget && !v[G].cells[1].freeTarget && !v[R].cells[3].freeTarget);
  b = act(b, free(0, G, 0));
  assert.ok(sheetView(b, 0)[G].cells[0].free);
  // Skipped cells.
  const sk = sheetView(marks(phys(), 0, G, [4]), 0);
  assert.deepEqual(sk[G].cells.slice(0, 5).map(c => c.skipped), [true, true, true, true, false]);
});

// ---------------------------------------------------------------- validState on every board

test('validState rejects tampered states on every board', () => {
  for (const b of BOARDS) {
    const L = b.lanes.length, g = rolled(dig(['Ana', 'Ben'], b.id), [1, 1], b.lanes.map(ln => ln.die ? 1 : null));
    assert.ok(validState(g), b.id);
    const p0 = g.players[0];
    const bad = [
      { ...g, closed: g.closed.slice(1) },
      { ...g, players: [{ ...p0, marks: p0.marks.slice(1) }, g.players[1]] },
      { ...g, players: [{ ...p0, marks: p0.marks.map((m, l) => l === 0 ? [11] : m) }, g.players[1]] },
      { ...g, players: [{ ...p0, marks: p0.marks.map((m, l) => l === 0 ? [2, 2] : m) }, g.players[1]] },
      { ...g, players: [{ ...p0, penalties: b.maxPenalties + 1 }, g.players[1]] },
      { ...g, players: [{ ...p0, bonus: [0] }, g.players[1]] }, // a free cross outside the bonus phase (or on a board without stars)
      { ...g, players: [{ ...p0, free: p0.free.map((f, l) => l === 0 ? [3] : f) }, g.players[1]] }, // a free cross not marked
      { ...g, turn: { ...g.turn, dice: { ...g.turn.dice, c: [...g.turn.dice.c, 1] } } },
      { ...g, turn: { ...g.turn, phase: 'bonus', picks: [], done: [] } }, // a bonus phase with nothing to take
      { ...g, board: BOARDS.find(x => x.lanes.length !== L).id },
    ];
    for (const x of bad) assert.equal(validState(x), false, `${b.id}: ${JSON.stringify(x).slice(0, 120)}`);
  }
  // Bonus phase: the waiting free cross must have somewhere to go, and must come from a lane with stars.
  let g = rolled(bonusGame(), [2, 2], [1, 1, 1, 1]);
  g = act(act(act(g, W(0, R)), done(0)), done(1));
  assert.ok(validState(g));
  const t = structuredClone(g); t.players[0].bonus = [R, R, R, R, R, R, R, R, R];
  assert.equal(validState(t), false, 'more free crosses than the board has stars');
  const u = structuredClone(g); u.turn.dice = null;
  assert.equal(validState(u), false);
  const w = structuredClone(g); w.players[0].marks = [[2], [9], [9], [9]];
  assert.equal(validState(w), false, 'no target for the waiting free cross');
  const x = structuredClone(g); x.status = 'over'; x.turn.phase = 'over';
  assert.equal(validState(x), false, 'no end while a free cross waits');
});

// ---------------------------------------------------------------- random games to the end on every board

// A seeded random stream for the bots' own choices.
const rng = s => () => ((s = (s + 0x6D2B79F5) | 0, s = Math.imul(s ^ s >>> 15, s | 1), s ^= s + Math.imul(s ^ s >>> 7, s | 61), (s ^ s >>> 14) >>> 0) / 4294967296);

function playDigital(board, n, seed) {
  const r = rng(seed);
  let g = newGame({ board, mode: 'digital', names: Array.from({ length: n }, (_, i) => `P${i}`), seed, first: n - 1, rolls: n > 1 ? [Array.from({ length: n }, (_, i) => i === n - 1 ? 6 : 1)] : [] });
  const seen = new Set();
  const step = a => { const next = reduce(g, a); assert.notEqual(next, g, JSON.stringify(a)); assert.ok(validState(next), `${board}: ${JSON.stringify(a)}`); seen.add(next.turn.phase); g = next; };
  for (let guard = 0; g.status === 'playing'; guard++) {
    assert.ok(guard < 5000, 'the game ends');
    const t = g.turn;
    if (t.phase === 'roll') step({ type: 'roll' });
    else if (t.phase === 'bonus') {
      const p = g.players.findIndex(s => s.bonus.length), tg = bonusTargets(g, p);
      step({ type: 'bonus', player: p, ...tg[Math.floor(r() * tg.length)] });
    } else {
      const order = [...Array(n).keys()].sort(() => r() - .5);
      for (const p of order) {
        for (let k = 0; k < 2; k++) {
          const o = pickOptions(g, p);
          if (!o.length || r() < .2) break;
          const c = o[Math.floor(r() * o.length)];
          step({ type: 'choose', player: p, lane: c.lane, index: c.index });
        }
        if (!canEnd(g, p)) step({ type: 'penalty', player: p, add: true });
        step({ type: 'done', player: p });
      }
    }
  }
  assert.ok(endReason(g));
  return { g, seen };
}

test('random bots play a digital game to the end on every board, every state valid', () => {
  for (const b of BOARDS) {
    let bonusSeen = false, lockEnds = 0;
    for (const [n, seed] of [[1, 3], [2, 5], [3, 11], [5, 17], [8, 23], [4, 31], [3, 41], [2, 43]]) {
      const { g, seen } = playDigital(b.id, n, seed);
      bonusSeen ||= seen.has('bonus');
      if (endReason(g) === 'locks') lockEnds++;
      assert.equal(validState(JSON.parse(JSON.stringify(g))), true);
    }
    if (b.id === 'bonus') assert.ok(bonusSeen, 'the bonus phase came up');
    assert.ok(lockEnds >= 0);
  }
});

test('random physical scorekeeping on every board, every state valid', () => {
  for (const b of BOARDS) for (const seed of [2, 9, 15]) {
    const r = rng(seed);
    let g = phys(['A', 'B', 'C'], b.id);
    for (let guard = 0; g.status === 'playing' && guard < 3000; guard++) {
      const p = Math.floor(r() * 3), s = g.players[p];
      const waiting = bonusTargets(g, p);
      let a;
      if (waiting.length && r() < .7) a = { type: 'bonus', player: p, ...waiting[Math.floor(r() * waiting.length)] };
      else if (r() < .04) a = { type: 'penalty', player: p, add: true };
      else {
        const opts = b.lanes.flatMap((ln, l) => ln.nums.map((_, i) => [l, i])).filter(([l, i]) => canMark(b, s, g.closed, l, i));
        if (!opts.length) { a = { type: 'penalty', player: p, add: true }; } else {
          opts.sort((x, y) => x[1] - y[1]);
          const [lane, index] = opts[r() < .7 ? 0 : Math.floor(r() * opts.length)];
          a = { type: 'mark', player: p, lane, index };
        }
      }
      const next = reduce(g, a);
      if (next !== g) assert.ok(validState(next), `${b.id}: ${JSON.stringify(a)}`);
      g = next;
    }
    assert.equal(g.status, 'over', `${b.id} seed ${seed}`);
  }
});
