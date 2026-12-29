// Bank online rooms through the real Worker against a real local D1, the same harness as crossix.test.js: a throwaway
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
import { validState, roller } from '../site/bank/engine.js';

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 14 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-bank-test-${crypto.randomUUID()}`);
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

const BASE = '/api/bank/rooms';
async function call(person, method, url, body) {
  const res = await worker.fetch(new Request(`https://games.nordgrenlabs.com${url}`, {
    method, headers: { authorization: `Bearer ${token(person)}` }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
const create = (p, rounds = 2, name = 'Host') => call(p, 'POST', BASE, { name, rounds });
const join = (p, code, name = 'Guest') => call(p, 'POST', `${BASE}/join`, { code, name });
const poll = (p, id, since) => call(p, 'GET', `${BASE}/${id}${since === undefined ? '' : `?since=${since}`}`);
const act = (p, id, action, expect = 0, actionId = crypto.randomUUID()) => call(p, 'POST', `${BASE}/${id}/actions`, { action, expect, actionId });
const away = (id, p) => db.prepare('UPDATE room_members SET seen = ? WHERE room_id = ? AND person_id = ?').bind(Date.now() - 61000, id, p).run();
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r; };

// A started game of n seats: everyone taps Roll for who goes first until one wins. Returns the room and the last view.
async function started(n, rounds = 2) {
  const c = ok(await create(P[0], rounds));
  const id = c.body.id;
  for (let i = 1; i < n; i++) ok(await join(P[i], c.body.view.room.code, `P${i}`));
  let r = ok(await act(P[0], id, { type: 'START' }));
  assert.deepEqual(r.body.view.game, { rollOff: { names: r.body.view.room.seats.map(s => s.name), rounds: [], cur: Array(n).fill(null) } });
  assert.equal((await act(P[0], id, { type: 'roll' }, r.body.version)).body.reason, 'not_started', 'no game roll before first is decided');
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff, i = o.cur.findIndex((d, k) => d === null && (o.rounds.at(-1)?.[k] ?? 1) !== null
      && (!o.rounds.length || o.rounds.at(-1)[k] === Math.max(...o.rounds.at(-1).filter(x => x !== null))));
    r = ok(await act(P[i], id, { type: 'firstRoll' }));
  }
  return { id, r };
}
// Every seat that still has to answer the roll passes (or banks); returns the last answer.
async function answerAll(id, r, bank = false) {
  const g = r.body.view.game;
  for (let i = 0; i < g.decided.length; i++) if (!g.decided[i]) r = ok(await act(P[i], id, { type: 'decide', n: g.n, bank }));
  return r;
}

test('create, join, start: rounds are the room\'s; 12 seats at most; Bank rooms never mix with other games', async () => {
  assert.deepEqual((await call(P[0], 'POST', BASE, { name: 'Ana' })).body, { error: 'invalid', reason: 'rounds' });
  assert.deepEqual((await create(P[0], 100)).body, { error: 'invalid', reason: 'rounds' });
  const c = ok(await create(P[0], 15, ' Ana '));
  assert.deepEqual(c.body.view, {
    room: { id: c.body.id, code: c.body.view.room.code, phase: 'lobby', host: 0, rounds: 15, hide: 0, canUndo: false, rematch: [], startedAt: null, endedAt: null,
      seats: [{ name: 'Ana', connected: true }] },
    game: null, you: 0,
  });
  const code = c.body.view.room.code;
  for (let i = 1; i < 12; i++) assert.equal(ok(await join(P[i], code.toLowerCase(), `P${i}`)).body.view.you, i);
  assert.deepEqual((await join(P[12], code)).body, { error: 'conflict', reason: 'full' });
  assert.equal((await call(P[12], 'POST', '/api/crossix/rooms/join', { code, name: 'B' })).status, 404);
  assert.equal((await call(P[0], 'GET', `/api/crossix/rooms/${c.body.id}`)).status, 404);
  assert.equal((await call(P[0], 'GET', `/api/bomb/rooms/${c.body.id}`)).status, 404);
  assert.equal((await poll(P[13], c.body.id)).status, 404, 'not seated: no such room');
  assert.deepEqual((await act(P[1], c.body.id, { type: 'START' })).body.reason, 'not_host');
});

test('a game: only the roller rolls, two rolls ask nothing, then everyone answers before the next roll, the game ends, rematch', async () => {
  const { id, r: first } = await started(3, 1);
  let g = first.body.view.game, r = first;
  assert.ok(validState(g));
  assert.deepEqual([g.round, g.rounds, g.phase, roller(g), g.firstRolls.length >= 1], [1, 1, 'roll', g.first, true]);
  for (const p of P) assert.ok(!first.text.includes(p), 'no person id in a view');
  const who = roller(g), other = (who + 1) % 3;
  assert.equal((await act(P[other], id, { type: 'roll' }, r.body.version)).body.reason, 'not_your_turn');
  assert.equal((await act(P[who], id, { type: 'roll' }, r.body.version - 1)).body.reason, 'stale');
  assert.equal((await act(P[who], id, { type: 'decide', n: 1, bank: true })).body.reason, 'stale', 'nothing to decide yet');
  r = ok(await act(P[who], id, { type: 'roll' }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.n, g.rolls, roller(g), g.pot === (g.dice[0] + g.dice[1] === 7 ? 70 : g.dice[0] + g.dice[1])],
    ['roll', 1, 1, other, true], 'the first roll asks nothing: straight to the next roller');
  assert.equal((await act(P[0], id, { type: 'decide', n: 1, bank: true })).body.reason, 'illegal', 'no banking on the first two rolls');
  r = ok(await act(P[other], id, { type: 'roll' }, r.body.version));
  assert.equal(r.body.view.game.phase, 'roll');
  r = ok(await act(P[roller(r.body.view.game)], id, { type: 'roll' }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.n, g.rolls, g.decided, g.pot > 0], ['decide', 3, 3, [false, false, false], true]);
  assert.equal((await act(P[roller(g)], id, { type: 'roll' }, r.body.version)).body.reason, 'illegal', 'no roll until everyone answered');
  for (const bad of [{ type: 'decide', n: 3 }, { type: 'decide', n: 3, bank: 'yes' }, { type: 'pass' }, { type: 'skip', seat: 12 }]) {
    assert.deepEqual((await act(P[0], id, bad)).body, { error: 'invalid', reason: 'action' });
  }
  assert.equal((await act(P[0], id, { type: 'decide', n: 4, bank: true })).body.reason, 'stale', 'an answer for another roll');
  // A held poll answers as soon as someone decides.
  const waiting = poll(P[2], id, r.body.version);
  r = ok(await act(P[0], id, { type: 'decide', n: 3, bank: false }, 0));
  assert.deepEqual((await waiting).body.view.game.decided, [true, false, false]);
  // The host takes back the last answer, never a roll.
  assert.equal(r.body.view.room.canUndo, true);
  assert.equal((await act(P[1], id, { type: 'undo' }, r.body.version)).body.reason, 'not_host');
  r = ok(await act(P[0], id, { type: 'undo' }, r.body.version));
  assert.deepEqual([r.body.view.game.decided, r.body.view.room.canUndo], [[false, false, false], false]);
  assert.equal((await act(P[0], id, { type: 'undo' }, r.body.version)).body.reason, 'illegal', 'never back over a roll');
  r = ok(await act(P[0], id, { type: 'decide', n: 3, bank: false }));
  assert.equal((await act(P[0], id, { type: 'decide', n: 3, bank: true })).body.reason, 'illegal', 'one answer per roll');
  assert.equal((await act(P[0], id, { type: 'skip', seat: 1 }, r.body.version)).body.reason, 'not_away');
  await away(id, P[1]);
  r = ok(await act(P[0], id, { type: 'skip', seat: 1 }, (await poll(P[0], id)).body.version));
  assert.deepEqual([r.body.view.game.decided, r.body.view.game.banked], [[true, true, false], [null, null, null]], 'a skip passes for them');
  r = ok(await act(P[2], id, { type: 'decide', n: 3, bank: true }));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.banked[2], g.scores[2], roller(g) !== 2], ['roll', g.pot, g.pot, true]);
  // The next roll is live: a seven ends the only round, and otherwise the others bank and that ends it. Either way the game is over.
  const banked = g.pot;
  r = ok(await act(P[roller(g)], id, { type: 'roll' }, r.body.version));
  if (r.body.view.game.phase === 'decide') r = await answerAll(id, r, true);
  g = r.body.view.game;
  assert.deepEqual([g.phase, r.body.view.room.phase, g.scores[2], typeof r.body.view.room.endedAt], ['over', 'over', banked, 'number']);
  assert.match(g.msg, g.bust ? /rolled a seven/ : /^Everyone banked\.$/);
  assert.deepEqual(g.scores.slice(0, 2).every(s => s > 0), !g.bust);
  assert.equal((await act(P[2], id, { type: 'boo' })).body.reason, 'illegal', 'nothing is booed once the game is over');
  assert.deepEqual([g.stats.rolls, g.stats.bad.reduce((a, b) => a + b), g.stats.lost.some(Boolean)], [g.n, +g.bust, g.bust], 'the final view carries the stats');
  if (g.bust) assert.equal((await act(P[0], id, { type: 'undo' }, r.body.version)).body.reason, 'illegal', 'a seven stands');
  else { // seat 0 banked, which left seat 1 the last one in: never asked, banked between rolls. The host takes that back.
    const u = ok(await act(P[0], id, { type: 'undo' }, r.body.version));
    assert.deepEqual([u.body.view.room.phase, u.body.view.game.phase, u.body.view.room.endedAt, u.body.view.game.banked[1]], ['game', 'roll', null, null]);
    r = ok(await act(P[1], id, { type: 'decide', n: u.body.view.game.n, bank: true }));
    assert.equal(r.body.view.game.phase, 'over');
  }
  assert.ok(validState(g));
  assert.equal((await act(P[0], id, { type: 'roll' }, r.body.version)).body.reason, 'illegal');
  for (const i of [0, 1, 2]) r = ok(await act(P[i], id, { type: 'REMATCH' }));
  assert.deepEqual(r.body.view.game.rollOff.cur, [null, null, null], 'a rematch rolls for first again');
  assert.equal(r.body.view.room.canUndo, false, 'and nothing of the last game can be undone');
  assert.equal((await act(P[0], id, { type: 'undo' }, r.body.version)).body.reason, 'not_started');
});

test('hide: the host hides answers for the last rounds; a bank shows to its own seat only until everyone has answered', async () => {
  const c = ok(await create(P[0], 1));
  const id = c.body.id;
  for (let i = 1; i < 3; i++) ok(await join(P[i], c.body.view.room.code, `P${i}`));
  assert.equal((await act(P[1], id, { type: 'hide', last: 3 })).body.reason, 'not_host');
  assert.deepEqual((await act(P[0], id, { type: 'hide', last: 4 })).body, { error: 'invalid', reason: 'action' });
  assert.equal(ok(await act(P[0], id, { type: 'hide', last: 5 }, 0)).body.view.room.hide, 5, 'set in the lobby, at any version');
  let r = ok(await act(P[0], id, { type: 'START' }));
  while (r.body.view.game.rollOff) r = ok(await act(P[r.body.view.game.rollOff.cur.findIndex((d, k) => d === null
    && (r.body.view.game.rollOff.rounds.at(-1)?.[k] ?? 1) !== null
    && (!r.body.view.game.rollOff.rounds.length || r.body.view.game.rollOff.rounds.at(-1)[k] === Math.max(...r.body.view.game.rollOff.rounds.at(-1).filter(x => x !== null))))], id, { type: 'firstRoll' }));
  assert.equal(r.body.view.game.hide, 5, 'the game starts with the room\'s setting');
  r = ok(await act(P[0], id, { type: 'hide', last: 3 }));
  assert.deepEqual([r.body.view.room.hide, r.body.view.game.hide], [3, 3], 'and the host can change it during the game');
  for (let k = 0; k < 3; k++) r = ok(await act(P[roller(r.body.view.game)], id, { type: 'roll' }, r.body.version));
  const { pot, n } = r.body.view.game;
  r = ok(await act(P[1], id, { type: 'decide', n, bank: true }));
  assert.deepEqual([r.body.view.game.banked[1], r.body.view.game.scores[1]], [pot, pot], 'my own bank shows to me');
  const others = (await poll(P[0], id)).body.view.game;
  assert.deepEqual([others.banked, others.scores, others.decided], [[null, null, null], [0, 0, 0], [false, true, false]], 'and to nobody else');
  r = ok(await act(P[0], id, { type: 'decide', n, bank: false }));
  assert.equal(r.body.view.game.banked[1], null, 'still hidden with one answer to come');
  r = ok(await act(P[0], id, { type: 'undo' }, r.body.version));
  assert.deepEqual([r.body.view.game.decided, r.body.view.game.hide], [[false, true, false], 3], 'an undo keeps the setting');
  ok(await act(P[0], id, { type: 'decide', n, bank: false }));
  r = ok(await act(P[2], id, { type: 'decide', n, bank: false }));
  assert.deepEqual([r.body.view.game.phase, r.body.view.game.banked, r.body.view.game.scores], ['roll', [null, pot, null], [0, pot, 0]], 'the last answer shows them all');
});

test('skip in the roll phase rolls for an away roller only; a stored game that is not a game is refused', async () => {
  const { id, r } = await started(2);
  const who = roller(r.body.view.game), me = 1 - who;
  await away(id, P[who]);
  const v = (await poll(P[me], id)).body.version;
  assert.equal((await act(P[who], id, { type: 'skip', seat: who }, v)).body.reason, 'illegal', 'never yourself');
  const s = ok(await act(P[me], id, { type: 'skip', seat: who }, v));
  assert.deepEqual([s.body.view.game.phase, s.body.view.game.n], ['roll', 1]);
  await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.pot', -5) WHERE id = ?").bind(id).run();
  assert.equal((await act(P[me], id, { type: 'decide', n: 1, bank: true })).status, 503);
});

test('boo: once each after a seven, at any version, never on the undo stack, gone at the next roll', async () => {
  const { id, r } = await started(3);
  assert.equal((await act(P[0], id, { type: 'boo' })).body.reason, 'illegal', 'no seven yet');
  await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.bust', json('true')) WHERE id = ?").bind(id).run();
  let b = ok(await act(P[1], id, { type: 'boo' }, 0));
  assert.deepEqual([b.body.view.game.boos, b.body.view.room.canUndo], [[1], false]);
  assert.equal((await act(P[1], id, { type: 'boo' })).body.reason, 'illegal', 'once each');
  b = ok(await act(P[0], id, { type: 'boo' }, r.body.version)); // an old version still counts
  assert.deepEqual(b.body.view.game.boos, [1, 0]);
  assert.equal(b.body.view.game.stats.boos.reduce((x, y) => x + y), 2, 'and are counted for the final screen');
  b = ok(await act(P[roller(b.body.view.game)], id, { type: 'roll' }, b.body.version));
  assert.deepEqual(b.body.view.game.boos, []);
});
