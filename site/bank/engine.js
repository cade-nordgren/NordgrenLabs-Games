// Bank's rules as a plain module, shared by the page (index.html) and the Worker (server/bank.js). No DOM here.

// The whole scoring rule. Returns the new bank, or null when the roll ends the round.
export function applyRoll(pot, rollNo, sum, doubles) {
  if (rollNo <= 3) return pot + (sum === 7 ? 70 : sum);
  if (sum === 7) return null;
  return doubles ? pot * 2 : pot + sum;
}
console.assert(applyRoll(0, 1, 7, false) === 70, 'safe 7 is worth 70');
console.assert(applyRoll(10, 3, 4, true) === 14, 'safe doubles only add');
console.assert(applyRoll(50, 4, 6, true) === 100, 'late doubles double');
console.assert(applyRoll(50, 4, 7, false) === null, 'late 7 ends the round');
console.assert(applyRoll(50, 5, 5, false) === 55, 'late roll adds');

// ---- Counts for the final screen (owner, 2026-12-24), kept in g.stats by both games. Per seat: sevens on a safe roll
// (lucky), sevens that ended a round (bad), boos received, and points left in the bank when a seven hit (lost).
// rolls counts every roll of the game.
export const newStats = n => ({ rolls: 0, ...Object.fromEntries(['lucky', 'bad', 'boos', 'lost'].map(k => [k, Array(n).fill(0)])) });
export const okStats = (s, n) => !!s && Number.isInteger(s.rolls) && s.rolls >= 0
  && ['lucky', 'bad', 'boos', 'lost'].every(k => Array.isArray(s[k]) && s[k].length === n && s[k].every(v => Number.isInteger(v) && v >= 0));
// Call before the roll changes g: who rolled, and the dice's sum. A game begun before stats counts from here on.
export function tally(g, who, sum) {
  if (!okStats(g.stats, g.scores.length)) g.stats = newStats(g.scores.length);
  g.stats.rolls++;
  if (sum !== 7) return;
  if (g.rolls < 3) g.stats.lucky[who]++;
  else { g.stats.bad[who]++; g.banked.forEach((b, i) => { if (b === null) g.stats.lost[i] += g.pot; }); }
}

// Whose roll it is: the next player still in the round, in seating order from g.turn.
export function roller(g) {
  const n = g.banked.length;
  for (let k = 0; k < n; k++) {
    const i = (g.turn + k) % n;
    if (g.banked[i] === null) return i;
  }
  return 0;
}

// ---- The online game (docs/plans/bank-online-contract.md): plain JSON, changed only by roll and decide, which return
// the same object when the move is not legal now. It keeps the one-phone game's field names (round, pot, rolls, turn,
// scores, banked, dice, msg, bust) so one screen draws both. From the third roll of a round on, everyone still in must
// pass or bank (decided) before the next roll. A round that ends moves straight on to the next: msg says how it ended.
export const MAX_ONLINE = 12;
export const MAX_ROUNDS = 99;

// first: who won the roll for first player; firstRolls: that roll's rounds, kept only to show them.
export const newGame = ({ names, rounds, first = 0, firstRolls = [], hide = 0 }) => ({
  v: 1, names, rounds, first, firstRolls, hide, round: 1, pot: 0, rolls: 0, n: 0, turn: first, phase: 'roll', dice: null,
  bust: false, msg: '', scores: names.map(() => 0), banked: names.map(() => null), decided: names.map(() => false),
  stats: newStats(names.length),
});

function endRound(g) {
  g.round++;
  g.pot = g.rolls = 0;
  g.banked.fill(null);
  g.decided.fill(false);
  g.phase = g.round > g.rounds ? 'over' : 'roll';
}

// n counts every roll of the game, so a late decision can name the roll it was for.
export function roll(g, [a, b]) {
  if (g.phase !== 'roll') return g;
  g = structuredClone(g);
  const who = roller(g), next = applyRoll(g.pot, g.rolls + 1, a + b, a === b);
  tally(g, who, a + b);
  g.rolls++; g.n++;
  g.dice = [a, b];
  g.boos = []; // the last seven's boos go when the next roll comes
  g.turn = (who + 1) % g.names.length;
  g.bust = next === null;
  if (g.bust) {
    g.msg = `${g.names[who]} rolled a seven. ${g.pot} lost.`;
    endRound(g);
  } else {
    g.msg = g.rolls > 3 && a === b ? `${g.names[who]} rolled doubles. The bank doubled to ${next}.`
      : a + b === 7 ? `${g.names[who]} rolled a safe seven. Plus 70.` : `${g.names[who]} rolled ${a + b}.`;
    g.pot = next;
    // The first two rolls ask nothing (owner, 2026-12-20): the next roll is safe too, so banking could only lose points.
    // Nor is the last player in ever asked: rolling again is their answer, and they may bank instead (decide below).
    if (g.rolls >= 3 && g.banked.filter(x => x === null).length > 1) {
      g.phase = 'decide';
      g.decided = g.banked.map(x => x !== null); // whoever banked earlier has nothing to decide
    }
  }
  return g;
}

export function decide(g, seat, bank) {
  const left = s => s.banked.filter(x => x === null).length;
  // The last player in banks between their own rolls, from the third roll on; they are never asked to continue.
  const last = g.phase === 'roll' && bank && g.rolls >= 3 && left(g) === 1 && g.banked[seat] === null;
  if (!last && (g.phase !== 'decide' || g.decided[seat] !== false)) return g;
  g = structuredClone(g);
  g.decided[seat] = true;
  if (bank) { g.scores[seat] += g.pot; g.banked[seat] = g.pot; }
  if (!left(g)) { g.msg = 'Everyone banked.'; endRound(g); }
  else if (left(g) === 1 || g.decided.every(Boolean)) g.phase = 'roll'; // one left: no need to wait for their answer
  return g;
}

// ---- Hidden answers (owner, 2026-12-25): the host can hide Continue and Bank in the last g.hide rounds (3 or 5; 0 is
// off). While a roll's answers are coming in, every other seat looks still in, with the bank not yet added to its
// score; when the last answer lands the phase leaves 'decide' and the table shows them together. A bank made on this
// roll is the only one equal to the pot, which grows with every roll.
export const hiding = g => !!g.hide && g.phase === 'decide' && g.round > g.rounds - g.hide;
export function viewFor(g, you) {
  if (!hiding(g)) return g;
  g = structuredClone(g);
  g.banked.forEach((b, i) => { if (i !== you && b === g.pot) { g.scores[i] -= b; g.banked[i] = null; } });
  return g;
}

// A stored game is outside data: check its shape before playing it.
// After a seven, each player may boo once, until the next roll (owner, 2026-12-21). boos lists the seats, first to last.
export function boo(g, seat) {
  if (!g.bust || g.phase === 'over' || (g.boos || []).includes(seat)) return g;
  g = structuredClone(g);
  g.boos = [...(g.boos || []), seat];
  const n = g.names.length;
  if (okStats(g.stats, n)) g.stats.boos[(g.turn + n - 1) % n]++; // whoever rolled the seven: the roll left turn one past them
  return g;
}

export function validState(g) {
  const int = (v, lo, hi = Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v >= lo && v <= hi;
  const n = g?.names?.length, each = (a, ok) => Array.isArray(a) && a.length === n && a.every(ok);
  return !!g && g.v === 1 && int(n, 2, MAX_ONLINE) && each(g.names, x => typeof x === 'string')
    && int(g.rounds, 1, MAX_ROUNDS) && int(g.round, 1, g.rounds + 1) && int(g.pot, 0) && int(g.rolls, 0) && int(g.n, 0)
    && int(g.turn, 0, n - 1) && int(g.first, 0, n - 1) && Array.isArray(g.firstRolls)
    && ['roll', 'decide', 'over'].includes(g.phase) && (g.phase === 'over') === (g.round > g.rounds)
    && (g.dice === null || (Array.isArray(g.dice) && g.dice.length === 2 && g.dice.every(d => int(d, 1, 6))))
    && typeof g.msg === 'string' && typeof g.bust === 'boolean'
    && (g.boos === undefined || (Array.isArray(g.boos) && g.boos.length <= n && g.boos.every(k => int(k, 0, n - 1)))) // absent in games begun before boos
    && (g.stats === undefined || okStats(g.stats, n)) // absent in games begun before stats
    && (g.hide === undefined || [0, 3, 5].includes(g.hide)) // absent in games begun before hidden answers
    && each(g.scores, s => int(s, 0)) && each(g.banked, x => x === null || int(x, 0)) && each(g.decided, d => typeof d === 'boolean');
}
