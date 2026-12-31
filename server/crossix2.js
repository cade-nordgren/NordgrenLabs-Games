// Crossix II online rooms: rooms.js with this adapter, Crossix's shape (server/crossix.js) plus the host's board pick in
// the lobby (Chain sheet's setVersion) and the bonus phase's free crosses (docs/plans/crossix2-engine-contract.md).
// The engine in site/crossix2/engine owns every rule; here: who may act, the server's roll, picks hidden until the roll
// resolves, Skip. Tentative picks stay on the phone: a player sends their final picks once, with Done.
import { newGame, reduce, validState } from '../site/crossix2/engine/reducer.js';
import { noPicks, bonusTargets } from '../site/crossix2/engine/moves.js';
import { BOARDS, MAX_ONLINE, MAX_LANES, boardOf, codeFrom } from '../site/crossix2/engine/boards.js';
import { isInt, seed } from './rooms.js';
import { CROSSIX, applyRollOff, okRollOff } from './crossix.js';

const lane = v => isInt(v, 0, MAX_LANES - 1);
const turn = v => isInt(v, 1, 1e6);
const okBoard = v => typeof v === 'string' && !!boardOf(v);

// The action as the server will use it, or null when its shape is wrong. Fields not listed are dropped.
function parse(a) {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return null;
  switch (a.type) {
    case 'START': case 'LEAVE': case 'REMATCH': case 'roll': case 'firstRoll': return { type: a.type };
    case 'setBoard': return okBoard(a.board) ? { type: a.type, board: a.board } : null;
    case 'reopen': return turn(a.n) ? { type: a.type, n: a.n } : null;
    case 'skip': return isInt(a.seat, 0, MAX_ONLINE - 1) ? { type: a.type, seat: a.seat } : null;
    case 'bonus': return turn(a.n) && lane(a.lane) && isInt(a.index, 0, 10) ? { type: a.type, n: a.n, lane: a.lane, index: a.index } : null;
    case 'done': {
      const k = a.picks;
      if (!turn(a.n) || !k || typeof k !== 'object' || typeof k.penalty !== 'boolean') return null;
      const c = k.colour;
      if (!(k.white === null || lane(k.white))) return null;
      if (!(c === null || (c && typeof c === 'object' && lane(c.lane) && (c.die === 0 || c.die === 1)))) return null;
      if (k.penalty && (k.white !== null || c !== null)) return null;
      return { type: a.type, n: a.n, picks: { white: k.white, colour: c && { lane: c.lane, die: c.die }, penalty: k.penalty } };
    }
    default: return null;
  }
}

// Player p's final picks for this roll through the engine's own actions (white, colour, penalty), then their Done.
// Null when the engine refuses any of them.
function finish(g, p, k) {
  if (g.turn.phase !== 'choose' || g.turn.done[p]) return null;
  let s = structuredClone(g);
  s.turn.picks[p] = noPicks(); // what they send replaces any picks kept from before a reopen
  const steps = [
    k.white !== null && { type: 'pick', player: p, kind: 'white', lane: k.white },
    k.colour && { type: 'pick', player: p, kind: 'colour', lane: k.colour.lane, die: k.colour.die },
    k.penalty && { type: 'penalty', player: p, add: true },
    { type: 'done', player: p },
  ];
  for (const a of steps.filter(Boolean)) {
    const n = reduce(s, a);
    if (n === s) return null;
    s = n;
  }
  return s;
}

function apply(room, next, seat, a, cur) {
  const g = room.game, t = g?.turn;
  if (a.type === 'setBoard') { // the host picks the board in the lobby; everyone sees it; fixed once the game starts
    if (g) return 'started';
    if (seat !== 0) return 'not_host';
    next.board = a.board;
    return next;
  }
  if (!g) return 'not_started';
  if (g.rollOff) {
    return applyRollOff(room, next, seat, a, cur,
      // A shuffled board's code (its lanes, or its stars) comes from a seed of its own: one made from the game's seed would tell players about it.
      (first, rolls, names) => newGame({ board: room.board, mode: 'digital', names, seed: seed(), first, rolls, code: boardOf(room.board)?.shuffle ? codeFrom(seed()) : undefined }));
  }
  if (a.type === 'firstRoll') return 'illegal';
  let game = null;
  switch (a.type) {
    case 'roll':
      if (seat !== t.active) return 'not_your_turn';
      game = reduce(g, a);
      break;
    // Done, reopen and a free cross name the roll they are for, so a late one never lands on the next roll.
    case 'done': case 'reopen':
      if (a.n !== t.n || t.phase !== 'choose') return 'stale';
      game = a.type === 'done' ? finish(g, seat, a.picks) : reduce(g, { type: 'done', player: seat, value: false });
      break;
    case 'bonus':
      if (a.n !== t.n) return 'stale';
      game = reduce(g, { type: 'bonus', player: seat, lane: a.lane, index: a.index });
      break;
    // Any player moves the game on past a phone that has not polled for a minute: rolls for them, ends their choice
    // with nothing picked (the roller then takes the penalty), or puts their free cross on its first target.
    case 'skip': {
      const k = a.seat;
      if (k === seat || !room.seats[k]) return 'illegal';
      if (cur.view.room.seats[k].connected) return 'not_away';
      if (t.phase === 'roll') game = k === t.active ? reduce(g, { type: 'roll' }) : null;
      else if (t.phase === 'bonus') {
        const tg = bonusTargets(g, k)[0];
        game = tg ? reduce(g, { type: 'bonus', player: k, ...tg }) : null;
      } else game = finish(g, k, k === t.active ? { ...noPicks(), penalty: true } : noPicks());
      break;
    }
    default: return 'illegal';
  }
  if (!game || game === g) return 'illegal';
  next.game = game;
  if (game.status === 'over') next.endedAt = Date.now();
  return next;
}

export const CROSSIX2 = {
  kind: 'crossix2', max: MAX_ONLINE,
  seat: CROSSIX.seat, // a name and an id never reused in the room
  // The board starts as the creator's pick (the first on the list when none is sent) and the host may change it in the lobby.
  settings: body => body.board === undefined ? { board: BOARDS[0].id } : okBoard(body.board) ? { board: body.board } : 'board',
  roomView: room => ({ board: room.board }),
  seatView: CROSSIX.seatView,
  parse,
  // A player's own picks, free cross or first-player die do not depend on anyone else's; nor does the lobby's board.
  anyVersion: new Set(['done', 'reopen', 'firstRoll', 'bonus', 'setBoard']),
  start: CROSSIX.start, // Start and every rematch begin with everyone rolling for who goes first
  apply,
  view: CROSSIX.view, // all public but the seed, the dice to come and other players' picks before the resolve
  check(g) {
    if (g.rollOff ? !okRollOff(g.rollOff) : !validState(g) || g.mode !== 'digital') throw new Error('bad crossix2 state');
  },
  over: g => g.status === 'over',
  presence: true,
};
