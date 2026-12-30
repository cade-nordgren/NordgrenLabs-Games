// Chain sheet online rooms through the real Worker against a real local D1, the same harness as bank.test.js: a throwaway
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
import { checkState, picks, VERSIONS } from '../site/chain/engine/core.js';

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 8 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-chain-test-${crypto.randomUUID()}`);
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

const BASE = '/api/chain/rooms';
async function call(person, method, url, body) {
  const res = await worker.fetch(new Request(`https://games.nordgrenlabs.com${url}`, {
    method, headers: { authorization: `Bearer ${token(person)}` }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
const create = (p, name = 'Host', extra = {}) => call(p, 'POST', BASE, { name, ...extra });
const join = (p, code, name = 'Guest') => call(p, 'POST', `${BASE}/join`, { code, name });
const poll = (p, id, since) => call(p, 'GET', `${BASE}/${id}${since === undefined ? '' : `?since=${since}`}`);
const act = (p, id, action, expect = 0, actionId = crypto.randomUUID()) => call(p, 'POST', `${BASE}/${id}/actions`, { action, expect, actionId });
const away = (id, p) => db.prepare('UPDATE room_members SET seen = ? WHERE room_id = ? AND person_id = ?').bind(Date.now() - 61000, id, p).run();
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r; };

// A started game of n seats: everyone taps Roll for who goes first until one wins. Returns the room and the last view.
async function started(n, extra) {
  const c = ok(await create(P[0], 'Host', extra));
  const id = c.body.id;
  for (let i = 1; i < n; i++) ok(await join(P[i], c.body.view.room.code, `P${i}`));
  let r = ok(await act(P[0], id, { type: 'START' }));
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff, i = o.cur.findIndex((d, k) => d === null && (o.rounds.at(-1)?.[k] ?? 1) !== null
      && (!o.rounds.length || o.rounds.at(-1)[k] === Math.max(...o.rounds.at(-1).filter(x => x !== null))));
    r = ok(await act(P[i], id, { type: 'firstRoll' }));
  }
  return { id, r };
}
// A write seat p can make on this roll (dice and box), or null.
function spot(g, p) {
  const R = VERSIONS[g.version], t = g.turns[p];
  for (const o of picks(g.dice, t.used)) { const box = R.targets(g.sheets[p], o.v)[0]; if (box) return { dice: o.dice, box }; }
  return null;
}

test('create, join, start: 5 seats at most; the host picks the version in the lobby; rooms never mix with other games', async () => {
  const c = ok(await create(P[0], ' Ana '));
  const id = c.body.id, code = c.body.view.room.code;
  assert.equal(c.body.view.room.version, 1, 'V1 unless chosen');
  assert.equal((await create(P[7], 'X', { version: 9 })).status, 400, 'no such version');
  assert.equal((await act(P[0], id, { type: 'START' })).body.reason, 'too_few_players');
  for (let i = 1; i < 5; i++) assert.equal(ok(await join(P[i], code, `P${i}`)).body.view.you, i);
  assert.deepEqual((await join(P[5], code)).body, { error: 'conflict', reason: 'full' });
  assert.equal((await act(P[1], id, { type: 'setVersion', version: 3 })).body.reason, 'not_host');
  assert.equal((await act(P[0], id, { type: 'setVersion', version: 6 })).status, 400);
  const r = ok(await act(P[0], id, { type: 'setVersion', version: 4 }));
  assert.equal(r.body.view.room.version, 4);
  assert.equal(ok(await poll(P[2], id)).body.view.room.version, 4, 'everyone sees it');
  assert.equal((await call(P[5], 'POST', '/api/triad/rooms/join', { code, name: 'B' })).status, 404, 'a Chain sheet code is no Triad room');
  assert.equal((await poll(P[5], id)).status, 404, 'not seated: no such room');
});

test('a whole roll: the roller rolls, then everyone marks at once and taps Done; late moves are stale', async () => {
  const { id, r: first } = await started(3, { version: 2 });
  let r = first, g = r.body.view.game;
  assert.ok(checkState(g));
  assert.equal(g.version, 2, 'the host\'s version');
  assert.equal((await act(P[0], id, { type: 'setVersion', version: 1 }, r.body.version)).body.reason, 'started');
  const who = g.roller, a = (who + 1) % 3, b = (who + 2) % 3;
  assert.equal((await act(P[a], id, { type: 'roll', n: 0 }, r.body.version)).body.reason, 'not_your_turn');
  assert.equal((await act(P[who], id, { type: 'roll' }, r.body.version)).status, 400, 'a roll names the roll number');
  r = ok(await act(P[who], id, { type: 'roll', n: 0 }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.n], ['mark', 1]);
  assert.ok(g.dice.every(d => d >= 1 && d <= 6), 'the server rolled');
  // Everyone marks from the same old version: none of it depends on anyone else.
  const v = r.body.version;
  ok(await act(P[a], id, { type: 'write', n: 1, ...spot(g, a) }, v));
  assert.equal((await act(P[b], id, { type: 'write', n: 1, dice: [0, 0], box: 'b' }, v)).body.reason, 'illegal', 'two different dice');
  assert.equal((await act(P[b], id, { type: 'write', n: 1, dice: [0], box: '<b>' }, v)).status, 400, 'a bad box name');
  ok(await act(P[b], id, { type: 'done', n: 1 }, v));
  r = ok(await act(P[a], id, { type: 'undo', n: 1 }, v));
  assert.ok(r.body.view.game.turns[a].left === 1 && !r.body.view.game.turns[a].done, 'undo before Done');
  ok(await act(P[a], id, { type: 'done', n: 1 }, v));
  assert.equal((await act(P[a], id, { type: 'done', n: 1 }, v)).body.reason, 'illegal', 'Done once');
  r = ok(await act(P[who], id, { type: 'done', n: 1 }, v));
  g = r.body.view.game;
  assert.deepEqual([g.phase, g.roller, g.n, g.sheets[who].pen], ['roll', a, 1, 1], 'the roller wrote nothing: a cross');
  assert.ok(checkState(g));
  r = ok(await act(P[a], id, { type: 'roll', n: 1 }, r.body.version));
  assert.equal((await act(P[b], id, { type: 'done', n: 1 }, r.body.version)).body.reason, 'stale', 'a late move names the old roll');
});

test('skip: anyone moves past a quiet phone, never their own', async () => {
  const { id, r: first } = await started(2);
  let r = first, g = r.body.view.game;
  const who = g.roller, other = 1 - who;
  assert.equal((await act(P[other], id, { type: 'skip', seat: who }, r.body.version)).body.reason, 'not_away');
  await away(id, P[who]);
  r = ok(await act(P[other], id, { type: 'skip', seat: who }, r.body.version));
  g = r.body.view.game;
  assert.deepEqual([g.roller, g.n, g.sheets[who].pen, g.last], [other, 1, 0, { k: 'skip', n: 1, p: who }], 'their turn passes, no cross');
  r = ok(await act(P[other], id, { type: 'roll', n: 1 }, r.body.version));
  r = ok(await act(P[other], id, { type: 'done', n: 2 }, r.body.version));
  assert.equal(r.body.view.game.phase, 'mark');
  r = ok(await act(P[other], id, { type: 'skip', seat: who }, r.body.version));
  assert.equal(r.body.view.game.roller, who, 'done for them, and the roll ended');
  assert.equal((await act(P[who], id, { type: 'skip', seat: who }, r.body.version)).body.reason, 'illegal', 'never yourself');
});

test('a game plays to the end, then a rematch rolls for first again in the same version', async () => {
  const { id, r: first } = await started(2, { version: 5 });
  let r = first;
  for (let k = 0; k < 400 && r.body.view.game.phase !== 'over'; k++) {
    const g = r.body.view.game;
    if (g.phase === 'roll') { r = ok(await act(P[g.roller], id, { type: 'roll', n: g.n }, r.body.version)); continue; }
    const p = g.turns.findIndex(t => !t.done), t = g.turns[p], s = t.left && spot(g, p);
    const a = t.queue.length ? { type: 'free', n: g.n, box: VERSIONS[5].freeTargets(g.sheets[p], t.queue[0])[0].t } : s ? { type: 'write', n: g.n, ...s } : { type: 'done', n: g.n };
    r = ok(await act(P[p], id, a, r.body.version));
    assert.ok(checkState(r.body.view.game));
  }
  assert.equal(r.body.view.game.phase, 'over');
  assert.equal(r.body.view.room.phase, 'over');
  assert.equal((await act(P[0], id, { type: 'save' })).body.reason, 'illegal', 'no saving a finished game');
  ok(await act(P[0], id, { type: 'REMATCH' }));
  r = ok(await act(P[1], id, { type: 'REMATCH' }));
  assert.ok(r.body.view.game.rollOff, 'everyone rolls for first again');
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff, i = o.cur.findIndex((d, k) => d === null && (!o.rounds.length || o.rounds.at(-1)[k] === Math.max(...o.rounds.at(-1).filter(x => x !== null))));
    r = ok(await act(P[i], id, { type: 'firstRoll' }));
  }
  assert.equal(r.body.view.game.version, 5);
});

test('save and exit: anyone pauses the game, nothing plays while paused, anyone resumes; a paused room outlives the idle day', async () => {
  const { id, r: first } = await started(3);
  let r = first, g = r.body.view.game;
  assert.equal(r.body.view.room.paused, null);
  r = ok(await act(P[g.roller], id, { type: 'roll', n: 0 }, r.body.version));
  g = r.body.view.game;
  const other = (g.roller + 1) % 3;
  r = ok(await act(P[other], id, { type: 'save' }, 0));
  assert.equal(r.body.view.room.paused, ['Host', 'P1', 'P2'][other], 'who saved it, for every phone');
  assert.equal(ok(await poll(P[g.roller], id)).body.view.room.paused, r.body.view.room.paused);
  assert.deepEqual(r.body.view.game.sheets, g.sheets, 'every sheet kept');
  assert.equal((await act(P[other], id, { type: 'write', n: 1, ...spot(g, other) }, r.body.version)).body.reason, 'paused');
  assert.equal((await act(P[g.roller], id, { type: 'done', n: 1 }, r.body.version)).body.reason, 'paused');
  assert.equal((await act(P[0], id, { type: 'LEAVE' })).body.reason, 'started', 'a seat stays in a paused game');
  ok(await act(P[0], id, { type: 'save' }, 0)); // already paused: no change
  // Two days idle: still there for everyone seated.
  await db.prepare('UPDATE rooms SET updated_at = ? WHERE id = ?').bind(Date.now() - 2 * 86400000, id).run();
  ok(await create(P[7], 'Cleaner'));
  r = ok(await act(P[2], id, { type: 'resume' }, 0));
  assert.equal(r.body.view.room.paused, null);
  assert.equal(r.body.view.game.n, 1, 'the same roll carries on');
  ok(await act(P[other], id, { type: 'write', n: 1, ...spot(g, other) }, r.body.version));
  const state = JSON.parse((await db.prepare('SELECT state FROM rooms WHERE id = ?').bind(id).first()).state);
  assert.ok(!('keepUntil' in state), 'resumed: back on the usual idle day');
});

test('save is refused in the lobby and during the roll for first (after the end: above)', async () => {
  const c = ok(await create(P[0]));
  assert.equal((await act(P[0], c.body.id, { type: 'save' })).body.reason, 'not_started');
  ok(await join(P[1], c.body.view.room.code));
  const r = ok(await act(P[0], c.body.id, { type: 'START' }));
  assert.ok(r.body.view.game.rollOff);
  assert.equal((await act(P[0], c.body.id, { type: 'save' })).body.reason, 'illegal');
});
