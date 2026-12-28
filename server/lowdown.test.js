// Lowdown online rooms through the real Worker against a real local D1, the same harness as rooms.test.js: a throwaway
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

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 10 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-lowdown-test-${crypto.randomUUID()}`);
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

const BASE = '/api/lowdown/rooms';
async function call(person, method, url, body) {
  const res = await worker.fetch(new Request(`https://games.nordgrenlabs.com${url}`, {
    method, headers: { authorization: `Bearer ${token(person)}` }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }), env);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
const create = (p, name = 'Host') => call(p, 'POST', BASE, { name });
const join = (p, code, name = 'Guest') => call(p, 'POST', `${BASE}/join`, { code, name });
const poll = (p, id, since) => call(p, 'GET', `${BASE}/${id}${since === undefined ? '' : `?since=${since}`}`);
const act = (p, id, action, expect, actionId = crypto.randomUUID()) => call(p, 'POST', `${BASE}/${id}/actions`, { action, expect, actionId });
const version = async id => (await db.prepare('SELECT version FROM rooms WHERE id = ?').bind(id).first()).version;
const rawGame = async id => JSON.parse((await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(id).first()).state).game;
const away = (id, p) => db.prepare('UPDATE room_members SET seen = ? WHERE room_id = ? AND person_id = ?').bind(Date.now() - 61000, id, p).run();

async function room(n) {
  const c = await create(P[0]);
  for (let i = 1; i < n; i++) assert.equal((await join(P[i], c.body.view.room.code, `P${i}`)).status, 200);
  return { id: c.body.id, code: c.body.view.room.code };
}
// Nothing private in any answer: no seed, no deck order, no person ids, and no face-down value.
function assertPrivate(res) {
  assert.ok(!/"seed"/.test(res.text), 'no seed');
  for (const p of P) assert.ok(!res.text.includes(p), 'no person id');
  const g = res.body.view?.game;
  if (g) {
    assert.equal(typeof g.deck, 'number', 'only the deck size');
    assert.ok(g.grids.flat().every(c => c.u || c.x || c.c === null), 'face-down cards carry no value');
  }
}
const ver = async (p, id) => (await poll(p, id)).body.version;

test('a game: create, join, start, opening flips, a turn, wrong turns refused, nothing hidden leaks', async () => {
  const r = await room(3);
  assert.equal((await join(P[3], r.code.toLowerCase(), 'Dee')).status, 200);
  assert.equal((await call(P[9], 'POST', '/api/crossix/rooms/join', { code: r.code, name: 'X' })).status, 404, 'not a Crossix room');
  assert.equal((await act(P[1], r.id, { type: 'START' }, await ver(P[1], r.id))).body.reason, 'not_host');
  let s = await act(P[0], r.id, { type: 'START' }, await ver(P[0], r.id));
  assert.equal(s.status, 200);
  assert.deepEqual([s.body.view.game.phase, s.body.view.game.players], ['flip', ['Host', 'P1', 'P2', 'Dee']]);
  assertPrivate(s);
  // Opening flips are any-version: the expect does not matter, and only two each.
  for (let p = 0; p < 4; p++) for (const i of [0, 5]) assert.equal((await act(P[p], r.id, { type: 'up', i }, 0)).status, 200);
  assert.equal((await act(P[0], r.id, { type: 'up', i: 7 }, 0)).body.reason, 'illegal');
  s = await poll(P[2], r.id);
  assertPrivate(s);
  const g = s.body.view.game;
  assert.equal(g.phase, 'play');
  assert.ok(g.grids.every(gr => gr.filter(c => c.u).length === 2));
  const t = g.turn, o = (t + 1) % 4;
  assert.equal((await act(P[o], r.id, { type: 'move', t: 'deck' }, s.body.version)).body.reason, 'illegal', 'not their turn');
  assert.equal((await act(P[t], r.id, { type: 'move', t: 'deck' }, s.body.version - 1)).body.reason, 'stale');
  assert.equal((await act(P[t], r.id, { type: 'move', t: 'warp' }, s.body.version)).body.reason, 'action');
  let m = await act(P[t], r.id, { type: 'move', t: 'deck' }, s.body.version);
  assert.equal(m.status, 200);
  assert.ok(Number.isInteger(m.body.view.game.hold.c), 'the drawn card shows');
  m = await act(P[t], r.id, { type: 'move', t: 'place', i: 3 }, m.body.version);
  assert.equal(m.status, 200);
  assertPrivate(m);
  assert.deepEqual([m.body.view.game.turn, m.body.view.game.grids[t][3].u], [o, true]);
  assert.equal((await act(P[0], r.id, { type: 'LEAVE' }, m.body.version)).body.reason, 'started', 'no leaving mid-game');
});

test('round end: anyone deals the next round; game over: everyone votes to play again', async () => {
  const r = await room(2);
  await act(P[0], r.id, { type: 'START' }, await ver(P[0], r.id));
  for (let p = 0; p < 2; p++) for (const i of [0, 1]) await act(P[p], r.id, { type: 'up', i }, 0);
  // Put the round one flip from its end: seat t has one card face down and nothing to clear.
  const row = await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(r.id).first(), st = JSON.parse(row.state);
  const t = st.game.turn;
  st.game.grids[t] = st.game.grids[t].map((c, i) => ({ c: Math.floor(i / 4), u: i !== 11, x: false }));
  st.game.totals = [0, 0];
  await db.prepare('UPDATE rooms SET state = ? WHERE id = ?').bind(JSON.stringify(st), r.id).run();
  let v = await ver(P[t], r.id);
  for (const [p, a] of [[t, { t: 'deck' }], [t, { t: 'toss' }], [t, { t: 'flip', i: 11 }]]) {
    const x = await act(P[p], r.id, { type: 'move', ...a }, v); assert.equal(x.status, 200, JSON.stringify(x.body)); v = x.body.version;
  }
  const o = 1 - t;
  let x = await act(P[o], r.id, { type: 'move', t: 'deck' }, v);
  x = await act(P[o], r.id, { type: 'move', t: 'place', i: 2 }, x.body.version);
  assert.equal(x.body.view.game.phase, 'scored');
  assert.ok(x.body.view.game.grids.flat().every(c => c.u && Number.isInteger(c.c)), 'all shown at the end');
  x = await act(P[o], r.id, { type: 'next' }, x.body.version);
  assert.deepEqual([x.body.view.game.phase, x.body.view.game.round], ['flip', 2]);
  assert.equal((await act(P[t], r.id, { type: 'next' }, x.body.version)).body.reason, 'illegal', 'only once');
  // Game over, then the rematch vote.
  const s2 = JSON.parse((await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(r.id).first()).state);
  s2.game.phase = 'over';
  await db.prepare('UPDATE rooms SET state = ? WHERE id = ?').bind(JSON.stringify(s2), r.id).run();
  let w = await act(P[0], r.id, { type: 'REMATCH' }, 0);
  assert.deepEqual([w.body.view.room.rematch, w.body.view.game.phase], [[0], 'over']);
  w = await act(P[1], r.id, { type: 'REMATCH' }, 0);
  assert.deepEqual([w.body.view.game.phase, w.body.view.game.round, w.body.view.game.totals], ['flip', 1, [0, 0]]);
});
