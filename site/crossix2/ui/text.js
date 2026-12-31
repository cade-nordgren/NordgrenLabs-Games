// Words the page builds from a board's data: lane tags, the rules sheet and the end-of-game line. Pure (no DOM), so
// a board added or retuned in ../engine/boards.js reads right with no wording edits, and tests can check the words.
import { boardFor, POINTS } from '../engine/boards.js';
import { endReason, closedLanes } from '../engine/reducer.js';

const and = names => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(names);
const or = names => new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(names);
const cap = s => s && s[0].toUpperCase() + s.slice(1);
const low = ln => ln.name.toLowerCase();
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
export const countWord = n => NUM[n] ?? String(n);
export const ordinal = n => ORD[n] ?? `${n}th`;
export const listOf = and;
export const orList = or;
const times = m => m === 2 ? 'double' : m === 3 ? 'triple' : m === 1 ? 'its normal points' : `${m} times`;
const failWords = f => f === 0 ? 'nothing' : f === 1 ? 'its normal points' : f === -1 ? 'its points as a loss' : `${f} times its points`;

// The short tag over a lane on the sheet, or '' for a plain lane. v: one lane of sheetView (or a board lane).
export function laneTag(v) {
  const parts = [];
  if (v.risky) {
    const r = v.risky, progress = v.crosses === undefined ? '' : ` \u00b7 ${v.crosses}/${r.min}`;
    parts.push(r.mult === 1 && r.fail === 0 ? `needs ${r.min}${progress}` : `${times(r.mult)} with ${r.min} crosses, else ${r.fail === 0 ? 'nothing' : times(r.fail)}${progress}`);
  }
  if (v.anyOrder) parts.push('any order');
  if (v.whiteOnly ?? !v.die) parts.push('white sum only');
  if (!v.lock && !v.anyOrder) parts.push('no lock');
  return cap(parts.join(', '));
}

// One cell's numbers as printed: "7", or a shared box "2-3".
export const cellText = v => Array.isArray(v) ? v.join('-') : String(v);

// How a lane's numbers run: "2 to 12", or each cell in order ("2, 11, 3 and 12", "2-3, 4-5 and 6").
function runOf(nums) {
  const steps = nums.every((n, i) => !i || (typeof n === 'number' && Math.abs(n - nums[i - 1]) === 1));
  return steps && nums.length > 2 ? `${nums[0]} to ${nums.at(-1)}` : and(nums.map(cellText));
}
const cellsWord = idx => and(idx.map(i => ordinal(i + 1)));

// "The sheet": what every lane holds and how it is crossed. A shuffled board before its game has no numbers yet.
export function sheetRules(b) {
  const out = [], runs = new Map();
  if (b.shuffle === true && !b.code) {
    out.push(`${cap(countWord(b.lanes.length))} lanes, each holding 2 to 12 in an order shuffled for every game. Everyone in the game plays the same lanes.`);
  } else {
    for (const ln of b.lanes) { const r = runOf(ln.nums); runs.set(r, [...(runs.get(r) || []), low(ln)]); }
    const shared = b.lanes.some(ln => ln.nums.some(Array.isArray)) ? ' A box with two numbers is crossed by either number, once.' : '';
    out.push(`${cap(countWord(b.lanes.length))} lanes: ${[...runs].map(([r, names]) => `${and(names)} ${r.includes(' to ') ? (names.length > 1 ? 'run' : 'runs') : (names.length > 1 ? 'have' : 'has')} ${r}`).join('; ')}.${shared}`);
  }
  const ordered = b.lanes.filter(ln => !ln.anyOrder);
  if (ordered.length) out.push(`Cross numbers off from left to right only${ordered.length < b.lanes.length ? ` (${and(ordered.map(low))})` : ''}. Anything you skip is gone for good.`);
  const locked = b.lanes.filter(ln => ln.lock);
  if (locked.length) {
    out.push(`The last number in ${locked.length === b.lanes.length ? 'a lane' : `${and(locked.map(low))}`} needs ${countWord(b.marksBeforeLast)} crosses in that lane first. It shares a cell with the lock: crossing it counts as two crosses and closes that color for everyone.`);
  }
  return out;
}

// "This board": what differs from a plain lane, from the data, then the board's own hand-written sentences.
export function boardRules(b) {
  const out = [];
  for (const ln of b.lanes) {
    if (ln.anyOrder) out.push(`${ln.name} is crossed in any order, each number once, so nothing in it is ever skipped.`);
    if (!ln.die) out.push(`${ln.name} has no die of its own: only the white sum can go there.`);
    if (!ln.lock) out.push(`${ln.name} has no lock and never closes.`);
    if (ln.risky) {
      const r = ln.risky;
      out.push(r.mult === 1 && r.fail === 0
        ? `${ln.name} scores only if you reach ${r.min} crosses (the lock counts). With fewer it scores nothing.`
        : `${ln.name} is risky: with ${r.min} or more crosses (the lock counts) it scores ${times(r.mult)}${r.mult > 1 ? ' its points' : ''}, with fewer it scores ${failWords(r.fail)}.`);
    }
  }
  const starred = b.lanes.filter(ln => ln.stars.length);
  if (starred.length) {
    const groups = new Map();
    for (const ln of starred) { const k = cellsWord(ln.stars); groups.set(k, [...(groups.get(k) || []), low(ln)]); }
    // Before its game a board with shuffled stars has no places to list yet.
    out.push(b.shuffle === 'stars' && !b.code
      ? `${cap(countWord(starred[0].stars.length))} starred cells in every lane, placed anew for every game and never on a 2 or a 12. Everyone in the game plays the same stars.`
      : `Starred cells: ${[...groups].map(([cells, names]) => `${and(names)} on ${names.length > 1 ? 'their' : 'its'} ${cells} ${ln1(cells)}`).join(', ')}.`);
    const o = b.bonus, where = o.sameLane ? 'any open lane' : 'another open lane';
    out.push(`Crossing a star earns a free cross once the roll is over. It goes ${o.target === 'next' ? `on the next cell of ${where}, just right of your newest cross there` : `on any cell ${where} would take now`}${o.lock ? '' : ', never on a lock'}${b.lanes.some(ln => ln.anyOrder) && o.target === 'next' ? ', and never in an any-order lane' : ''}.`);
    out.push(`A free cross is not optional, and it is lost when it has nowhere to go. A free cross on a star ${o.chain ? 'earns another' : 'earns nothing more'}.`);
    out.push('With your own dice, a free cross waits on your sheet: tap a cell with a gold ring to take it when you like.');
  }
  if (b.sets) out.push(`When you have crossed the same number in every color lane, that number is a set. Each set scores ${b.sets.points} points at the end; a lock counts once it is crossed.`);
  return [...out, ...b.rules];
}
const ln1 = cells => cells.includes(' and ') ? 'cells' : 'cell';

// "Scoring": the points table up to the longest lane, penalties, the end.
export function scoringRules(b) {
  const most = Math.max(...b.lanes.map(ln => ln.nums.length + (ln.lock ? 1 : 0)));
  return [
    `Each lane scores by its crosses: ${POINTS.slice(1, most + 1).join(', ')}.`,
    `Each penalty is minus ${b.penalty}.`,
    `The game ends when someone takes a ${ordinal(b.maxPenalties)} penalty or ${countWord(b.locksToEnd)} ${b.locksToEnd === 1 ? 'color is' : 'colors are'} locked.`,
  ];
}

// Why the game ended, with the true count of closed colours (Crossix said "Two" even when three were closed).
export function endLine(g) {
  const b = boardFor(g), why = endReason(g);
  if (why === 'penalties') {
    const who = g.players.filter(p => p.penalties >= b.maxPenalties).map(p => p.name);
    return `${g.players.length === 1 ? 'A' : `${and(who)} took a`} ${ordinal(b.maxPenalties)} penalty.`;
  }
  if (why !== 'locks') return '';
  const shut = closedLanes(g).map(l => low(b.lanes[l]));
  return `${cap(countWord(shut.length))} ${shut.length === 1 ? 'color is' : 'colors are'} locked: ${and(shut)}.`;
}
