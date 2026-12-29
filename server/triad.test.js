// Triad online rooms through the real Worker against a real local D1, the same harness as bank.test.js: a throwaway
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
import { validState, fits, total, rolled, COLORS } from '../site/triad/engine.js';

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 8 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-triad-test-${crypto.randomUUID()}`);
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

const BASE = '/api/triad/rooms';
async function call(person, method, url, body) {
  const res = await worker.fetch(new Request(`https://games.nordgrenlabs.com${url}`, {
    method, headers: { authorization: `Bearer ${token(person)}` }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
const create = (p, name = 'Host') => call(p, 'POST', BASE, { name });
const join = (p, code, name = 'Guest') => call(p, 'POST', `${BASE}/join`, { code, name });
const poll = (p, id, since) => call(p, 'GET', `${BASE}/${id}${since === undefined ? '' : `?since=${since}`}`);
const act = (p, id, action, expect = 0, actionId = crypto.randomUUID()) => call(p, 'POST', `${BASE}/${id}/actions`, { action, expect, actionId });
const away = (id, p) => db.prepare('UPDATE room_members SET seen = ? WHERE room_id = ? AND person_id = ?').bind(Date.now() - 61000, id, p).run();
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r; };

// A started game of n seats: everyone taps Roll for who goes first until one wins. Returns the room and the last view.
async function started(n) {
  const c = ok(await create(P[0]));
  const id = c.body.id;
  for (let i = 1; i < n; i++) ok(await join(P[i], c.body.view.room.code, `P${i}`));
  let r = ok(await act(P[0], id, { type: 'START' }));
  assert.deepEqual(r.body.view.game, { rollOff: { names: r.body.view.room.seats.map(s => s.name), rounds: [], cur: Array(n).fill(null) } });
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff, i = o.cur.findIndex((d, k) => d === null && (o.rounds.at(-1)?.[k] ?? 1) !== null
      && (!o.rounds.length || o.rounds.at(-1)[k] === Math.max(...o.rounds.at(-1).filter(x => x !== null))));
    r = ok(await act(P[i], id, { type: 'firstRoll' }));
  }
  return { id, r };
}
// The first box in a rolled row where seat p's sheet takes this roll's total, or null.
function spot(g, p) {
  for (const c of rolled(g)) for (let i = 0; i < 9; i++) if (fits(g.sheets[p], c, i, total(g))) return { color: c, i };
  return null;
}

test('create, join, start: 5 seats at most; Triad rooms never mix with other games', async () => {
  const c = ok(await create(P[0], ' Ana '));
  const code = c.body.view.room.code;
  assert.equal((await act(P[0], c.body.id, { type: 'START' })).body.reason, 'too_few_players');
  for (let i = 1; i < 5; i++) assert.equal(ok(await join(P[i], code, `P${i}`)).body.view.you, i);
  assert.deepEqual((await join(P[5], code)).body, { error: 'conflict', reason: 'full' });
  assert.equal((await call(P[5], 'POST', '/api/summit/rooms/join', { code, name: 'B' })).status, 404, 'a Triad code is no Summit room');
  assert.equal((await poll(P[5], c.body.id)).status, 404, 'not seated: no such room');
});

test('a whole roll: the roller picks, rolls again once, writes; the others write or pass at once', async () => {
  const { id, r: first } = await started(3);
  let r = first, g = r.body.view.game;
  assert.ok(validState(g));
  const who = g.roller, a = (who + 1) % 3, b = (who + 2) % 3;
  assert.equal((await act(P[a], id, { type: 'roll', picked: [true, true, true] }, r.body.version)).body.reason, 'not_your_turn');
  assert.equal((await act(P[who], id, { type: 'roll', picked: [false, false, false] }, r.body.version)).body.reason, 'illegal');
  assert.equal((await act(P[who], id, { type: 'roll', picked: [true, 1, true] }, r.body.version)).status, 400, 'a bad shape');
  r = ok(await act(P[who], id, { type: 'roll', picked: [true, false, true] }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.n, g.dice[1]], ['rolled', 1, null]);
  assert.ok(g.dice[0] >= 1 && g.dice[0] <= 6 && g.dice[2] >= 1 && g.dice[2] <= 6, 'the server rolled');
  assert.equal((await act(P[a], id, { type: 'pass', n: 1 }, r.body.version)).body.reason, 'illegal', 'the others wait for the roller');
  r = ok(await act(P[who], id, { type: 'reroll', n: 1 }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.n, g.rerolled, g.dice[1]], [2, true, null]);
  assert.equal((await act(P[who], id, { type: 'reroll', n: 2 }, r.body.version)).body.reason, 'illegal', 'one re-roll');
  assert.equal((await act(P[who], id, { type: 'miss', n: 1 }, r.body.version)).body.reason, 'stale', 'a late move names the old roll');
  r = ok(await act(P[who], id, { type: 'write', n: 2, ...spot(g, who) }, r.body.version));
  g = r.body.view.game;
  assert.equal(g.phase, 'others');
  // Two writes sent from the same old version both land: neither depends on the other.
  const v = r.body.version;
  ok(await act(P[a], id, { type: 'write', n: 2, ...spot(g, a) }, v));
  r = ok(await act(P[b], id, { type: 'pass', n: 2 }, v));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.roller, g.n], ['roll', a, 2]);
  assert.equal(COLORS.flatMap(c => g.sheets[who][c]).filter(x => x !== null).length, 1, 'the roller wrote once');
  assert.ok(validState(g));
});

test('skip: anyone moves past a quiet phone, never their own', async () => {
  const { id, r: first } = await started(2);
  let r = first, g = r.body.view.game;
  const who = g.roller, other = 1 - who;
  assert.equal((await act(P[other], id, { type: 'skip', seat: who }, r.body.version)).body.reason, 'not_away');
  await away(id, P[who]);
  r = ok(await act(P[other], id, { type: 'skip', seat: who }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.roller, g.sheets[who].miss, g.last], [other, 0, { k: 'skip', p: who }], 'their turn passes, no misthrow');
  r = ok(await act(P[other], id, { type: 'roll', picked: [true, true, true] }, r.body.version));
  r = ok(await act(P[other], id, { type: 'miss', n: r.body.view.game.n }, r.body.version));
  assert.equal(r.body.view.game.phase, 'others');
  r = ok(await act(P[other], id, { type: 'skip', seat: who }, r.body.version));
  assert.equal(r.body.view.game.roller, who, 'passed for them, and the roll ended');
  assert.equal((await act(P[who], id, { type: 'skip', seat: who }, r.body.version)).body.reason, 'illegal', 'never yourself');
});

test('a game plays to the end, then a rematch rolls for first again', async () => {
  const { id, r: first } = await started(2);
  let r = first;
  for (let k = 0; k < 400 && r.body.view.game.phase !== 'over'; k++) {
    const g = r.body.view.game;
    if (g.phase === 'roll') r = ok(await act(P[g.roller], id, { type: 'roll', picked: [true, true, true] }, r.body.version));
    else if (g.phase === 'rolled') { const s = spot(g, g.roller); r = ok(await act(P[g.roller], id, s ? { type: 'write', n: g.n, ...s } : { type: 'miss', n: g.n }, r.body.version)); }
    else { const p = 1 - g.roller, s = spot(g, p); r = ok(await act(P[p], id, s ? { type: 'write', n: g.n, ...s } : { type: 'pass', n: g.n }, r.body.version)); }
    assert.ok(validState(r.body.view.game));
  }
  assert.equal(r.body.view.game.phase, 'over');
  assert.equal(r.body.view.room.phase, 'over');
  ok(await act(P[0], id, { type: 'REMATCH' }));
  r = ok(await act(P[1], id, { type: 'REMATCH' }));
  assert.ok(r.body.view.game.rollOff, 'everyone rolls for first again');
});
