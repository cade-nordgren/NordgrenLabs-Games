// Crossix II online rooms through the real Worker against a real local D1, the same harness as rooms.test.js: a throwaway
// key pair, hand-signed tokens (one per person), and no network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getPlatformProxy } from 'wrangler';
import worker from './worker.js';
import { timing } from './rooms.js';
import { validState, rollers, rollWinner, endReason } from '../site/crossix2/engine/reducer.js';
import { pickOptions, noPicks, bonusTargets } from '../site/crossix2/engine/moves.js';
import { boardFor, isCode, codeFrom } from '../site/crossix2/engine/boards.js';

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 10 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-crossix2-test-${crypto.randomUUID()}`);
let proxy, env, db;
before(async () => {
  proxy = await getPlatformProxy({ configPath: '../wrangler.jsonc', environment: 'dev', persist: { path: dir } });
  db = proxy.env.DB;
  for (const file of ['0001_saves.sql', '0002_rooms.sql']) {
    const sql = readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8').replace(/^--.*$/gm, '');
    await db.batch(sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  }
  env = { ...proxy.env, CLERK_PUBLISHABLE_KEY: 'pk_test_games', CLERK_JWT_KEY: publicKey.export({ type: 'spki', format: 'pem' }), CLERK_ISSUER: ISSUER };
  globalThis.fetch = () => { throw new Error('network call attempted'); };
  Object.assign(timing, { hold: 300, interval: 30 });
});
after(async () => {
  await proxy.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const BASE = '/api/crossix2/rooms';
async function call(person, method, url, body) {
  const res = await worker.fetch(new Request(`https://games.nordgrenlabs.com${url}`, {
    method, headers: { authorization: `Bearer ${token(person)}` }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }), env);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
const create = (p, name = 'Host', extra = {}) => call(p, 'POST', BASE, { name, ...extra });
const join = (p, code, name = 'Guest') => call(p, 'POST', `${BASE}/join`, { code, name });
const poll = (p, id, since) => call(p, 'GET', `${BASE}/${id}${since === undefined ? '' : `?since=${since}`}`);
const act = (p, id, action, expect, actionId = crypto.randomUUID()) => call(p, 'POST', `${BASE}/${id}/actions`, { action, expect, actionId });
const version = async id => (await db.prepare('SELECT version FROM rooms WHERE id = ?').bind(id).first()).version;
const rawGame = async id => JSON.parse((await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(id).first()).state).game;
const away = (id, p) => db.prepare('UPDATE room_members SET seen = ? WHERE room_id = ? AND person_id = ?').bind(Date.now() - 61000, id, p).run();


async function room(n, extra) {
  const c = await create(P[0], 'Host', extra);
  for (let i = 1; i < n; i++) assert.equal((await join(P[i], c.body.view.room.code, `P${i}`)).status, 200);
  return { id: c.body.id, code: c.body.view.room.code };
}
// Every seat taps Roll for who goes first, round after round, until the game starts. Returns the last answer.
async function rollOff(id) {
  let r = await poll(P[0], id);
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff, who = rollers(o.rounds, o.names.length).filter(i => o.cur[i] === null);
    for (const i of who) { r = await act(P[i], id, { type: 'firstRoll' }, 0); assert.equal(r.status, 200, JSON.stringify(r.body)); }
  }
  return r;
}
// Started with seat 0 first (stored as if seat 0 won the roll), so a test knows who rolls.
async function started(n, extra) {
  const r = await room(n, extra);
  let s = await act(P[0], r.id, { type: 'START' }, await version(r.id));
  assert.equal(s.status, 200);
  s = await rollOff(r.id);
  const g = s.body.view.game;
  assert.equal(rollWinner(g.rolls, n), g.first);
  assert.equal(g.turn.active, g.first, 'the winner of the roll for first rolls first');
  const rolls = JSON.stringify([[6, ...Array(n - 1).fill(1)]]);
  await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.first', 0, '$.game.turn.active', 0, '$.game.rolls', json(?)) WHERE id = ?").bind(rolls, r.id).run();
  assert.ok(validState(await rawGame(r.id)));
  return { ...r, v: s.body.version, view: (await poll(P[0], r.id)).body.view };
}
async function setDice(id, dice) {
  const s = JSON.parse((await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(id).first()).state);
  s.game.turn.dice = dice;
  assert.ok(validState(s.game));
  await db.prepare('UPDATE rooms SET state = ? WHERE id = ?').bind(JSON.stringify(s), id).run();
}
const pick = (white = null, colour = null, penalty = false) => ({ white, colour, penalty });
const ok = (r, msg) => { assert.equal(r.status, 200, msg ?? JSON.stringify(r.body)); return r; };

function assertPrivate(res, seat) {
  assert.ok(!/"rng"|"seed"/.test(res.text), 'no seed or rng');
  for (const p of P) assert.ok(!res.text.includes(p), 'no person id');
  const t = res.body.view?.game?.turn;
  if (t?.phase === 'choose') t.picks.forEach((k, i) => assert.ok(i === seat || k === null, `seat ${seat} saw seat ${i}'s picks`));
}

test('the board: the first on the list unless chosen, the host changes it in the lobby, everyone sees it, fixed once started', async () => {
  const c = await create(P[0], 'Ana');
  assert.equal(c.status, 200);
  assert.deepEqual(c.body.view.room, { id: c.body.id, code: c.body.view.room.code, phase: 'lobby', host: 0, board: 'scrambled', rematch: [],
    startedAt: null, endedAt: null, seats: [{ name: 'Ana', id: 0, connected: true }] });
  assert.equal((await create(P[7], 'X', { board: 'nope' })).body.reason, 'board');
  assert.equal((await create(P[7], 'X', { board: 7 })).body.reason, 'board');
  assert.equal((await create(P[7], 'X', { board: 'classic' })).body.reason, 'board', 'Classic is Crossix, not on this list');
  assert.equal(ok(await create(P[7], 'X', { board: 'risky' })).body.view.room.board, 'risky');
  const id = c.body.id;
  await join(P[1], c.body.view.room.code, 'Ben');
  assert.equal((await act(P[1], id, { type: 'setBoard', board: 'fifth' }, 0)).body.reason, 'not_host');
  assert.equal((await act(P[0], id, { type: 'setBoard', board: 'nope' }, 0)).status, 400);
  ok(await act(P[0], id, { type: 'setBoard', board: 'fifth' }, 0));
  assert.equal(ok(await poll(P[1], id)).body.view.room.board, 'fifth', 'everyone sees it');
  ok(await act(P[0], id, { type: 'START' }, await version(id)));
  assert.equal((await act(P[0], id, { type: 'setBoard', board: 'risky' }, 0)).body.reason, 'started', 'not during the roll for first');
  const s = await rollOff(id);
  const g = s.body.view.game;
  assert.equal(g.board, 'fifth', 'the game is on the host\'s board');
  assert.equal(g.players[0].marks.length, 5);
  assert.equal(s.body.view.room.board, 'fifth');
  assert.ok(validState(await rawGame(id)));
  assert.equal((await act(P[0], id, { type: 'setBoard', board: 'risky' }, 0)).body.reason, 'started');
  // Crossix and Crossix II rooms never mix.
  assert.equal((await call(P[2], 'POST', '/api/crossix/rooms/join', { code: c.body.view.room.code, name: 'C' })).status, 404);
  assert.equal((await call(P[0], 'GET', `/api/crossix/rooms/${id}`)).status, 404);
  const old = await call(P[9], 'POST', '/api/crossix/rooms', { name: 'O' });
  assert.equal((await join(P[8], old.body.view.room.code)).status, 404);
});

test('a roll on Crossix\'s lanes: only the active seat rolls, Done checks the picks, the last Done resolves', async () => {
  const { id, v } = await started(3, { board: 'sets' });
  assert.equal((await act(P[1], id, { type: 'roll' }, v)).body.reason, 'not_your_turn');
  let r = ok(await act(P[0], id, { type: 'roll' }, v));
  assertPrivate(r, 0);
  await setDice(id, { w: [3, 4], c: [1, 2, 6, 5] });
  const done = (p, picks) => act(P[p], id, { type: 'done', n: 1, picks }, 0);
  assert.equal((await done(1, pick(null, { lane: 2, die: 0 }))).body.reason, 'illegal');
  assert.equal((await done(0, pick(null, null))).body.reason, 'illegal', 'the roller needs a pick or the penalty');
  assert.equal((await done(0, pick(4))).body.reason, 'illegal', 'no fifth lane on this board');
  assert.equal((await act(P[1], id, { type: 'bonus', n: 1, lane: 0, index: 0 }, 0)).body.reason, 'illegal', 'no free cross to take');
  ok(await done(1, pick(3)));
  ok(await done(0, pick(1, { lane: 2, die: 1 })));
  r = ok(await done(2, pick()));
  const g = r.body.view.game;
  assert.deepEqual([g.turn.phase, g.turn.active, g.turn.n], ['roll', 1, 2]);
  assert.deepEqual(g.players[0].marks, [[], [5], [2], []]);
  assert.deepEqual(g.players[1].marks, [[], [], [], [5]]);
});

test('bonus squares: a star crossed opens the bonus phase; each seat takes its own free cross; Skip takes it for an away seat', async () => {
  const { id, v, view } = await started(3, { board: 'bonus' });
  // The game has a board code of its own, so every seat plays the same stars: two a lane.
  const raw = await rawGame(id);
  assert.ok(isCode(raw.code) && raw.code !== codeFrom(raw.seed) && view.game.code === raw.code);
  assert.deepEqual(boardFor(view.game).lanes.map(l => l.stars.length), [2, 2, 2, 2]);
  // The rest plays on the listed stars (third and fourth cells), as a game from before the stars moved: no code.
  await db.prepare("UPDATE rooms SET state = json_remove(state, '$.game.code') WHERE id = ?").bind(id).run();
  ok(await act(P[0], id, { type: 'roll' }, v));
  await setDice(id, { w: [2, 2], c: [1, 1, 1, 1] }); // white 4: red's third cell (a star); green 4 is its ninth (none)
  ok(await act(P[1], id, { type: 'done', n: 1, picks: pick(0) }, 0)); // Ben: red 4, a star
  ok(await act(P[2], id, { type: 'done', n: 1, picks: pick(0) }, 0)); // Cy: red 4, a star
  let r = ok(await act(P[0], id, { type: 'done', n: 1, picks: pick(2) }, 0)); // Ana: green 4, not a star
  let g = r.body.view.game;
  assert.equal(g.turn.phase, 'bonus');
  assert.deepEqual(g.players.map(p => p.bonus), [[], [0], [0]]);
  assert.equal((await act(P[0], id, { type: 'roll' }, r.body.version)).body.reason, 'illegal', 'no roll while free crosses wait');
  assert.equal((await act(P[0], id, { type: 'bonus', n: 1, lane: 1, index: 0 }, 0)).body.reason, 'illegal', 'Ana has none');
  assert.equal((await act(P[1], id, { type: 'bonus', n: 1, lane: 0, index: 3 }, 0)).body.reason, 'illegal', 'not the star\'s own lane');
  assert.equal((await act(P[1], id, { type: 'bonus', n: 1, lane: 1, index: 1 }, 0)).body.reason, 'illegal', 'only the next cell');
  assert.equal((await act(P[1], id, { type: 'bonus', n: 2, lane: 1, index: 0 }, 0)).body.reason, 'stale');
  r = ok(await act(P[1], id, { type: 'bonus', n: 1, lane: 3, index: 0, player: 2 }, 0)); // a player field is ignored
  g = r.body.view.game;
  assert.deepEqual(g.players[1].free, [[], [], [], [0]]);
  assert.deepEqual(g.players[2].bonus, [0], 'Cy still has his');
  assert.equal(g.turn.phase, 'bonus');
  // Cy is away: anyone puts his free cross on its first target (yellow's first cell).
  assert.equal((await act(P[0], id, { type: 'skip', seat: 2 }, r.body.version)).body.reason, 'not_away');
  await away(id, P[2]);
  r = ok(await act(P[0], id, { type: 'skip', seat: 2 }, (await poll(P[0], id)).body.version));
  g = r.body.view.game;
  assert.deepEqual(g.players[2].marks[1], [0]);
  assert.deepEqual(g.players[2].free, [[], [0], [], []]);
  assert.deepEqual([g.turn.phase, g.turn.active, g.turn.n], ['roll', 1, 2], 'then the next seat rolls');
  assert.ok(validState(await rawGame(id)));
});

const rng = s => () => ((s = (s + 0x6D2B79F5) | 0, s = Math.imul(s ^ s >>> 15, s | 1), s ^= s + Math.imul(s ^ s >>> 7, s | 61), (s ^ s >>> 14) >>> 0) / 4294967296);

// Plays a started room to the end like the phones do: roll, everyone's picks from the engine's options on their own
// view, then any free crosses. The stored state is checked after every step.
async function playToEnd(id, n, seedNo) {
  const rand = rng(seedNo);
  let r = await poll(P[0], id), steps = 0, bonusSeen = false;
  while (r.body.view.room.phase === 'game') {
    assert.ok(++steps < 2000, 'the game ends');
    let t = r.body.view.game.turn;
    if (t.phase === 'roll') {
      r = ok(await act(P[t.active], id, { type: 'roll' }, r.body.version));
      assertPrivate(r, t.active);
      for (const seat of [...Array(n).keys()].sort(() => rand() - .5)) {
        const view = ok(await poll(P[seat], id)).body.view;
        const g = { ...view.game, seed: 0, rng: 0, turn: { ...view.game.turn, picks: view.game.turn.picks.map(k => k ?? noPicks()) } };
        let k = noPicks();
        for (let tries = 0; tries < 2; tries++) {
          const opts = pickOptions({ ...g, turn: { ...g.turn, picks: g.turn.picks.map((x, i) => i === seat ? k : x) } }, seat);
          if (!opts.length || rand() < .25) break;
          k = opts[Math.floor(rand() * opts.length)].pick;
        }
        if (seat === g.turn.active && k.white === null && k.colour === null) k = { ...noPicks(), penalty: true };
        r = ok(await act(P[seat], id, { type: 'done', n: g.turn.n, picks: k }, 0), JSON.stringify(k));
        assertPrivate(r, seat);
        assert.ok(validState(await rawGame(id)));
      }
    } else {
      assert.equal(t.phase, 'bonus');
      bonusSeen = true;
      const g = r.body.view.game, seat = g.players.findIndex(p => p.bonus.length), tg = bonusTargets(g, seat);
      r = ok(await act(P[seat], id, { type: 'bonus', n: t.n, ...tg[Math.floor(rand() * tg.length)] }, 0));
      assert.ok(validState(await rawGame(id)));
    }
  }
  const g = r.body.view.game;
  assert.equal(g.status, 'over');
  assert.ok(endReason(g));
  assert.equal(typeof r.body.view.room.endedAt, 'number');
  return { r, bonusSeen };
}

test('seeded random games to the end on every board; a rematch keeps the board', async () => {
  let bonusSeen = false;
  for (const [board, n, s] of [['bonus', 3, 5], ['bonus', 4, 8], ['fifth', 2, 13], ['risky', 3, 17], ['scrambled', 2, 19], ['switchback', 3, 29], ['sets', 3, 31], ['sprint', 3, 23]]) {
    const { id } = await started(n, { board });
    await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.seed', ?, '$.game.rng', ?) WHERE id = ?").bind(s, s, id).run();
    const out = await playToEnd(id, n, s);
    if (board === 'bonus') bonusSeen ||= out.bonusSeen;
    let r = out.r;
    assert.equal(r.body.view.game.board, board);
    if (board !== 'bonus') continue;
    for (let p = 0; p < n; p++) r = await act(P[p], id, { type: 'REMATCH' }, 0);
    assert.ok(r.body.view.game.rollOff, 'a rematch rolls again for who goes first');
    r = await rollOff(id);
    assert.equal(r.body.view.game.board, board, 'the rematch is on the same board');
    assert.ok(isCode(r.body.view.game.code), 'with a board code, so stars of its own');
  }
  assert.ok(bonusSeen, 'a bonus phase came up online');
});

test('scrambled online: a board code of its own, the same lanes on every seat, and a rematch shuffles again', async () => {
  const { id } = await started(3, { board: 'scrambled' });
  const raw = await rawGame(id);
  assert.ok(isCode(raw.code));
  assert.notEqual(raw.code, codeFrom(raw.seed), 'not made from the hidden game seed');
  const views = await Promise.all([0, 1, 2].map(p => poll(P[p], id)));
  assert.deepEqual(views.map(v => v.body.view.game.code), [raw.code, raw.code, raw.code]);
  assert.equal(new Set(views.map(v => JSON.stringify(boardFor(v.body.view.game).lanes))).size, 1, 'every seat plays the same lanes');
  let r = (await playToEnd(id, 3, 19)).r;
  for (let p = 0; p < 3; p++) r = await act(P[p], id, { type: 'REMATCH' }, 0);
  r = await rollOff(id);
  const again = r.body.view.game;
  assert.equal(again.board, 'scrambled');
  assert.ok(isCode(again.code) && again.code !== raw.code, 'a new code');
  assert.notDeepEqual(boardFor(again).lanes, boardFor(raw).lanes, 'new lanes');
  assert.ok(validState(await rawGame(id)));
});

test('input validation: 400 for a bad board or a bad free cross', async () => {
  const { id, v } = await started(2);
  for (const action of [
    { type: 'setBoard' }, { type: 'setBoard', board: 3 }, { type: 'setBoard', board: 'Classic' }, { type: 'setBoard', board: 'classic' },
    { type: 'bonus', n: 1, lane: 0 }, { type: 'bonus', n: 1, lane: 6, index: 0 }, { type: 'bonus', n: 1, lane: 0, index: 11 },
    { type: 'bonus', n: 0, lane: 0, index: 0 }, { type: 'bonus', lane: 0, index: 0 },
    { type: 'done', n: 1, picks: { white: 6, colour: null, penalty: false } },
  ]) {
    const r = await act(P[0], id, action, v);
    assert.equal(r.status, 400, JSON.stringify(action));
  }
  assert.equal(await version(id), v);
});
