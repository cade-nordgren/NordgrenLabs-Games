// Which cells may be marked, on any board. Ordered lanes are marked left to right only (anything left of the newest
// mark is gone for good); an any-order lane takes each of its numbers once, in any order.
import { boardFor, cellHas, lastIndex, isLockCell, takesColour, isStar, crosses, setsOf } from './boards.js';

// The cell of lane l that holds value (a shared box holds two), or -1.
export const indexOf = (b, l, value) => b.lanes[l] ? b.lanes[l].nums.findIndex(v => cellHas(v, value)) : -1;
const newest = (sheet, l) => sheet.marks[l].length ? sheet.marks[l][sheet.marks[l].length - 1] : -1;
// A lock needs marksBeforeLast crosses in its lane first.
export const lockReady = (b, sheet, l) => sheet.marks[l].length >= b.marksBeforeLast;
const isLane = (b, l) => Number.isInteger(l) && l >= 0 && l < b.lanes.length;

export function canMark(b, sheet, closed, l, i) {
  if (!isLane(b, l) || closed[l]) return false;
  const ln = b.lanes[l];
  if (!Number.isInteger(i) || i < 0 || i > lastIndex(ln)) return false;
  if (ln.anyOrder) return !sheet.marks[l].includes(i);
  if (i <= newest(sheet, l)) return false;
  return !isLockCell(ln, i) || lockReady(b, sheet, l);
}

// Left of the newest mark and not marked: skipped, never usable again (never in an any-order lane).
export const isSkipped = (b, sheet, l, i) => !b.lanes[l].anyOrder && i < newest(sheet, l) && !sheet.marks[l].includes(i);

export const whiteSum = dice => dice.w[0] + dice.w[1];

// A player's tentative picks for this roll: { white: lane or null, colour: { lane, die } or null, penalty }. Only the
// active player may pick a colour, and only in a lane with a die. Picks apply white first, then colour, each against
// the sheet as it stands after the one before; closures from this roll wait for the resolve, so every pick checks the
// lanes closed before the roll. A pick and a penalty never stand together.
export const noPicks = () => ({ white: null, colour: null, penalty: false });
export const hasPicks = pick => pick.white != null || pick.colour != null;
export const canEnd = (g, p) => p !== g.turn.active || hasPicks(g.turn.picks[p]) || !!g.turn.picks[p].penalty;

// The sheet after the picks, or null when they do not apply. locked: lanes locked by them; stars: the lane of each
// star they crossed (each earns a free cross).
export function applyPicks(b, sheet, closed, dice, pick) {
  const s = { marks: sheet.marks.map(m => [...m]), locks: [...sheet.locks] }, locked = [], stars = [];
  const put = (l, value) => {
    const i = indexOf(b, l, value);
    if (!canMark(b, s, closed, l, i)) return false;
    s.marks[l].push(i);
    if (isStar(b.lanes[l], i)) stars.push(l);
    if (isLockCell(b.lanes[l], i)) { s.locks[l] = true; locked.push(l); }
    return true;
  };
  if (pick.white != null && !put(pick.white, whiteSum(dice))) return null;
  if (pick.colour) {
    const l = pick.colour.lane, c = dice.c[l], w = dice.w[pick.colour.die];
    if (!isLane(b, l) || !takesColour(b.lanes[l]) || c == null || w == null || !put(l, w + c)) return null;
  }
  return { marks: s.marks, locks: s.locks, locked, stars };
}

// Every pick player p could make now, as the whole pick it would leave: [{ lane, index, kind, pick }].
// A cell already picked is not listed (tapping it again takes the pick back).
export function pickOptions(g, p) {
  const t = g.turn, b = boardFor(g);
  if (t?.phase !== 'choose' || t.done[p]) return [];
  const cur = t.picks[p], out = [];
  const tryPick = (kind, lane, value, pick) => {
    const index = indexOf(b, lane, value);
    if (index < 0 || out.some(o => o.lane === lane && o.index === index && o.kind === kind)) return;
    if (applyPicks(b, g.players[p], g.closed, t.dice, pick)) out.push({ lane, index, kind, pick });
  };
  b.lanes.forEach((_, l) => {
    if (cur.white !== l) tryPick('white', l, whiteSum(t.dice), { ...cur, white: l });
    if (p !== t.active || t.dice.c[l] == null) return;
    t.dice.w.forEach((w, die) => {
      if (cur.colour?.lane === l && cur.colour.die === die) return;
      if (cur.colour?.lane === l && indexOf(b, l, w + t.dice.c[l]) === indexOf(b, l, t.dice.w[cur.colour.die] + t.dice.c[l])) return;
      tryPick('colour', l, w + t.dice.c[l], { ...cur, colour: { lane: l, die } });
    });
  });
  return out;
}

// Where a pick sits on the sheet: [{ kind, lane, index }].
export function pickedCells(b, dice, pick) {
  const out = [];
  if (pick.white != null) out.push({ kind: 'white', lane: pick.white, index: indexOf(b, pick.white, whiteSum(dice)) });
  if (pick.colour) out.push({ kind: 'colour', lane: pick.colour.lane, index: indexOf(b, pick.colour.lane, dice.w[pick.colour.die] + dice.c[pick.colour.lane]) });
  return out;
}

const countPicks = pick => (pick.white != null ? 1 : 0) + (pick.colour ? 1 : 0);

// What a tap on one cell means for player p while choosing, and the whole pick it leaves:
//   pick  the cell is one of their picks; a tap takes it back
//   legal it can be added beside their picks (a non-active player, with one pick only, may also move it here)
//   swap  legal on its own but not together with their picks; a tap puts it in and drops what conflicts,
//         keeping as many picks as possible (white first on a tie)
//   none  not legal even alone
export function cellChoice(g, p, lane, index) {
  const t = g.turn, none = { state: 'none', pick: null }, b = boardFor(g);
  if (t?.phase !== 'choose' || t.done[p] || !g.players[p] || !isLane(b, lane)) return none;
  const cur = t.picks[p], sheet = g.players[p], ok = k => !!applyPicks(b, sheet, g.closed, t.dice, k);
  const mine = pickedCells(b, t.dice, cur).find(c => c.lane === lane && c.index === index);
  if (mine) return { state: 'pick', kind: mine.kind, pick: { ...cur, [mine.kind]: null } };
  const cands = [];
  if (indexOf(b, lane, whiteSum(t.dice)) === index) cands.push(['white', lane]);
  if (p === t.active && t.dice.c[lane] != null) {
    t.dice.w.forEach((w, die) => { if (indexOf(b, lane, w + t.dice.c[lane]) === index) cands.push(['colour', { lane, die }]); });
  }
  let add = null, swap = null;
  for (const [kind, value] of cands) {
    const full = { ...cur, penalty: false, [kind]: value }, alone = { ...noPicks(), [kind]: value }; // a pick unticks the penalty
    const free = cur[kind] == null || p !== t.active; // a non-active player's single pick simply moves
    if (free && ok(full)) { add ??= full; continue; }
    const best = ok(full) ? full : ok(alone) ? alone : null;
    if (best && (!swap || countPicks(best) > countPicks(swap))) swap = best;
  }
  return add ? { state: 'legal', pick: add } : swap ? { state: 'swap', pick: swap } : none;
}

// Where a free cross earned in lane `from` may go now: [{ lane, index }] (the board's bonus options decide).
export function freeTargets(b, closed, sheet, from) {
  const o = b.bonus;
  return b.lanes.flatMap((ln, l) => {
    if ((l === from && !o.sameLane) || closed[l]) return [];
    const cells = o.target === 'any' ? ln.nums.map((_, i) => i) : ln.anyOrder ? [] : [newest(sheet, l) + 1];
    return cells.filter(i => canMark(b, sheet, closed, l, i) && (o.lock || !isLockCell(ln, i))).map(index => ({ lane: l, index }));
  });
}
// The targets for player p's oldest free cross, or [] when they have none.
export const bonusTargets = (g, p) => {
  const s = g.players[p];
  return s?.bonus?.length ? freeTargets(boardFor(g), g.closed, s, s.bonus[0]) : [];
};

// A sets board's progress for player p, one entry per number (ascending), or null on other boards:
//   { value, lanes (the lanes with a die), have: [crossed, per one of those lanes], done (a set), dead (a lane has skipped it or closed
//   without it, so it can never be a set) }
export function setsView(g, p) {
  const b = boardFor(g), s = g.players[p];
  if (!b.sets) return null;
  const dice = b.lanes.flatMap((ln, l) => takesColour(ln) ? [l] : []), done = setsOf(b, s);
  return [...b.lanes[dice[0]].nums].sort((x, y) => x - y).map(value => {
    const have = dice.map(l => s.marks[l].includes(indexOf(b, l, value)));
    const dead = dice.some((l, k) => !have[k] && (g.closed[l] || isSkipped(b, s, l, indexOf(b, l, value))));
    return { value, lanes: dice, have, done: done.includes(value), dead };
  });
}

// Everything a page needs to draw player p's sheet on any board, lane by lane:
//   { id, name, closed, locked (p holds its lock), anyOrder, whiteOnly, lock, risky, crosses, lockNeed, cells }
//   cell: { index, value, marked, free (a free cross), skipped, star, lock, choice ('pick' | 'legal' | 'swap' | 'none'
//          while p chooses a digital roll, else null), picked ('white' | 'colour' | null), freeTarget }
// lockNeed: crosses still needed before the lock may be taken (0 when it may). A risky lane's risky is its { min,
// mult, fail }.
export function sheetView(g, p) {
  const b = boardFor(g), s = g.players[p], t = g.turn;
  const choosing = t?.phase === 'choose' && !t.done[p];
  const picks = t?.phase === 'choose' ? pickedCells(b, t.dice, t.picks[p]) : [];
  const targets = bonusTargets(g, p);
  return b.lanes.map((ln, l) => ({
    id: ln.id, name: ln.name, closed: g.closed[l], locked: s.locks[l], anyOrder: ln.anyOrder, whiteOnly: !takesColour(ln),
    lock: ln.lock, risky: ln.risky, crosses: crosses(s, l), lockNeed: ln.lock ? Math.max(0, b.marksBeforeLast - s.marks[l].length) : 0,
    cells: ln.nums.map((value, index) => ({
      index, value, marked: s.marks[l].includes(index), free: s.free[l].includes(index), skipped: isSkipped(b, s, l, index),
      star: isStar(ln, index), lock: isLockCell(ln, index),
      choice: choosing ? cellChoice(g, p, l, index).state : null,
      picked: picks.find(c => c.lane === l && c.index === index)?.kind ?? null,
      freeTarget: targets.some(x => x.lane === l && x.index === index),
    })),
  }));
}
