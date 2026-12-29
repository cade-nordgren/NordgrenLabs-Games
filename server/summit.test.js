// Summit online rooms through the real Worker against a real local D1, the same harness as bank.test.js: a throwaway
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
import { validState, options, climbersOut, summits, H } from '../site/summit/engine.js';

const ISSUER = 'https://clerk.nordgrenlabs.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(person) {
  const t = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: ISSUER, azp: 'https://games.nordgrenlabs.com', sub: 'user_x', sid: 's', iat: t - 10, exp: t + 600, nl_person_id: person })}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}
const P = Array.from({ length: 8 }, () => crypto.randomUUID());

const dir = path.join(os.tmpdir(), `games-summit-test-${crypto.randomUUID()}`);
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

const BASE = '/api/summit/rooms';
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
// The active seat rolls until a roll climbs something (a bust passes the turn on, to whoever is next).
async function rollToChoose(id, r) {
  for (let i = 0; i < 200; i++) {
    const g = r.body.view.game;
    if (g.phase === 'choose') return r;
    r = ok(await act(P[g.turn], id, { type: 'roll' }, r.body.version));
  }
  throw new Error('never a climbing roll');
}
const key = c => [...c].sort((a, b) => a - b).join();

test('create, join, start: 4 seats at most; Summit rooms never mix with other games', async () => {
  const c = ok(await create(P[0], ' Ana '));
  assert.deepEqual(c.body.view, {
    room: { id: c.body.id, code: c.body.view.room.code, phase: 'lobby', host: 0, rematch: [], startedAt: null, endedAt: null,
      seats: [{ name: 'Ana', connected: true }] },
    game: null, you: 0,
  });
  const code = c.body.view.room.code;
  assert.deepEqual((await act(P[0], c.body.id, { type: 'START' })).body, { error: 'conflict', reason: 'too_few_players', version: 1, view: c.body.view });
  for (let i = 1; i < 4; i++) assert.equal(ok(await join(P[i], code.toLowerCase(), `P${i}`)).body.view.you, i);
  assert.deepEqual((await join(P[4], code)).body, { error: 'conflict', reason: 'full' });
  assert.equal((await act(P[1], c.body.id, { type: 'START' })).body.reason, 'not_host');
  // Rooms are per game, both ways.
  assert.equal((await call(P[4], 'POST', '/api/bank/rooms/join', { code, name: 'B' })).status, 404);
  assert.equal((await call(P[4], 'POST', '/api/crossix/rooms/join', { code, name: 'B' })).status, 404);
  assert.equal((await call(P[0], 'GET', `/api/bank/rooms/${c.body.id}`)).status, 404);
  const bank = ok(await call(P[5], 'POST', '/api/bank/rooms', { name: 'Bo', rounds: 2 }));
  assert.equal((await join(P[6], bank.body.view.room.code)).status, 404, 'a Bank code is no Summit room');
  assert.equal((await poll(P[5], c.body.id)).status, 404, 'not seated: no such room');
  assert.equal((await call(P[5], 'GET', `${BASE}/${bank.body.id}`)).status, 404);
  assert.equal((await poll(P[4], c.body.id)).status, 404);
});

test('the roll-off decides who goes first; skip rolls for an away seat during it', async () => {
  const c = ok(await create(P[0]));
  ok(await join(P[1], c.body.view.room.code));
  let r = ok(await act(P[0], c.body.id, { type: 'START' }));
  for (const t of ['roll', 'stop', 'choose']) {
    const a = t === 'choose' ? { type: t, n: 0, cols: [1] } : t === 'stop' ? { type: t, n: 0 } : { type: t };
    assert.equal((await act(P[0], c.body.id, a, r.body.version)).body.reason, 'not_started', `${t} before first is decided`);
  }
  assert.equal((await act(P[0], c.body.id, { type: 'skip', seat: 1 }, r.body.version)).body.reason, 'not_away');
  await away(c.body.id, P[1]);
  r = ok(await act(P[0], c.body.id, { type: 'skip', seat: 1 }, r.body.version));
  assert.equal(typeof r.body.view.game.rollOff.cur[1], 'number', 'rolled for them');
  assert.equal((await act(P[1], c.body.id, { type: 'skip', seat: 1 }, r.body.version)).body.reason, 'illegal', 'never yourself');
  assert.equal((await act(P[1], c.body.id, { type: 'firstRoll' })).body.reason, 'illegal', 'one die each');
  r = ok(await act(P[0], c.body.id, { type: 'firstRoll' }));
  while (r.body.view.game.rollOff) {
    const o = r.body.view.game.rollOff;
    r = ok(await act(P[o.cur.findIndex((d, k) => d === null && (o.rounds.at(-1)?.[k] ?? 1) !== null)], c.body.id, { type: 'firstRoll' }));
  }
  const g = r.body.view.game;
  assert.ok(validState(g));
  assert.deepEqual([g.phase, g.turn, g.n, g.firstRolls.length >= 1], ['roll', g.first, 0, true]);
  assert.equal((await act(P[0], c.body.id, { type: 'firstRoll' })).body.reason, 'illegal', 'no first roll once decided');
  for (const p of P) assert.ok(!r.text.includes(p), 'no person id in a view');
});

test('roll, choose, stop: only the active seat; stale and illegal moves refused; bad shapes are 400', async () => {
  const { id, r: first } = await started(3);
  let r = first, g = r.body.view.game;
  const who = g.turn, other = (who + 1) % 3;
  assert.equal((await act(P[other], id, { type: 'roll' }, r.body.version)).body.reason, 'not_your_turn');
  assert.equal((await act(P[who], id, { type: 'roll' }, r.body.version - 1)).body.reason, 'stale');
  assert.equal((await act(P[who], id, { type: 'choose', n: 0, cols: [1] }, r.body.version)).body.reason, 'illegal', 'nothing to choose yet');
  assert.equal((await act(P[who], id, { type: 'stop', n: 0 }, r.body.version)).body.reason, 'illegal', 'nothing climbed, nothing to bank');
  r = await rollToChoose(id, r);
  g = r.body.view.game;
  assert.ok(validState(g));
  const me = g.turn, opts = options(g, g.dice), v = r.body.version;
  assert.equal(g.dice.length, 4);
  assert.ok(g.dice.every(d => d >= 1 && d <= 6));
  assert.equal((await act(P[(me + 1) % 3], id, { type: 'choose', n: g.n, cols: opts[0].cols }, v)).body.reason, 'not_your_turn');
  assert.equal((await act(P[(me + 1) % 3], id, { type: 'stop', n: g.n }, v)).body.reason, 'not_your_turn');
  assert.equal((await act(P[me], id, { type: 'roll' }, v)).body.reason, 'illegal', 'choose first');
  assert.equal((await act(P[me], id, { type: 'stop', n: g.n }, v)).body.reason, 'illegal', 'choose first');
  assert.equal((await act(P[me], id, { type: 'choose', n: g.n + 1, cols: opts[0].cols }, v)).body.reason, 'stale', 'another roll');
  assert.equal((await act(P[me], id, { type: 'stop', n: g.n - 1 }, v)).body.reason, 'stale');
  const keys = new Set(opts.map(o => key(o.cols)));
  let bad;
  for (let a = 0; a < 11 && !bad; a++) for (let b = a; b < 11 && !bad; b++) if (!keys.has(key([a, b]))) bad = [a, b];
  assert.deepEqual((await act(P[me], id, { type: 'choose', n: g.n, cols: bad }, v)).body.reason, 'illegal', 'not an option');
  for (const a of [{ type: 'choose', n: g.n }, { type: 'choose', cols: [1] }, { type: 'choose', n: g.n, cols: [] }, { type: 'choose', n: g.n, cols: [1, 2, 3] },
    { type: 'choose', n: g.n, cols: [11] }, { type: 'choose', n: g.n, cols: [-1] }, { type: 'choose', n: g.n, cols: ['1'] }, { type: 'choose', n: g.n, cols: [1.5] },
    { type: 'choose', n: g.n, cols: 1 }, { type: 'stop' }, { type: 'stop', n: '1' }, { type: 'skip' }, { type: 'skip', seat: 4 }, { type: 'skip', seat: -1 },
    { type: 'decide', n: 1, bank: true }, { type: 'bust' }, { type: 5 }, {}, null]) {
    assert.deepEqual((await act(P[me], id, a)).body, { error: 'invalid', reason: 'action' }, JSON.stringify(a));
  }
  // A held poll answers as soon as the choice lands.
  const waiting = poll(P[other], id, v);
  r = ok(await act(P[me], id, { type: 'choose', n: g.n, cols: opts[0].cols }, v));
  const after = r.body.view.game;
  assert.deepEqual([after.phase, after.turn, climbersOut(after), after.dice], ['roll', me, new Set(opts[0].cols).size, null]);
  assert.equal((await waiting).body.view.game.n, g.n);
  assert.equal((await act(P[me], id, { type: 'choose', n: g.n, cols: opts[0].cols }, r.body.version)).body.reason, 'illegal', 'one choice per roll');
  // Stopping banks the climb and passes the turn.
  const run = after.run.map((x, i) => x === null ? null : i).filter(x => x !== null);
  r = ok(await act(P[me], id, { type: 'stop', n: g.n }, r.body.version));
  const done = r.body.view.game;
  assert.deepEqual([done.turn, done.last.k, done.last.p, done.run.every(x => x === null)], [(me + 1) % 3, 'stop', me, true]);
  for (const c of run) assert.equal(done.prog[me][c], after.run[c]);
  assert.equal((await act(P[me], id, { type: 'roll' }, r.body.version)).body.reason, 'not_your_turn', 'the turn has moved on');
  assert.equal((await act(P[me], id, { type: 'LEAVE' })).body.reason, 'started');
});

test('skip ends an away active player\'s turn with nothing banked; refused while connected', async () => {
  const { id, r: first } = await started(2);
  let r = await rollToChoose(id, first);
  const g = r.body.view.game, me = g.turn, them = 1 - me;
  r = ok(await act(P[me], id, { type: 'choose', n: g.n, cols: options(g, g.dice)[0].cols }, r.body.version));
  assert.equal((await act(P[them], id, { type: 'skip', seat: me }, r.body.version)).body.reason, 'not_away');
  await away(id, P[me]);
  const v = (await poll(P[them], id)).body.version;
  assert.equal((await act(P[me], id, { type: 'skip', seat: me }, v)).body.reason, 'illegal', 'never yourself');
  assert.equal((await act(P[them], id, { type: 'skip', seat: them }, v)).body.reason, 'illegal', 'never yourself');
  assert.equal((await act(P[them], id, { type: 'skip', seat: me }, v - 1)).body.reason, 'stale');
  r = ok(await act(P[them], id, { type: 'skip', seat: me }, v));
  const s = r.body.view.game;
  assert.deepEqual([s.turn, s.last, s.run.every(x => x === null), s.prog[me].every(x => x === 0)], [them, { k: 'skip', p: me }, true, true]);
  // Only the active seat can be skipped, and only while away.
  await away(id, P[me]);
  assert.equal((await act(P[them], id, { type: 'skip', seat: me }, r.body.version)).body.reason, 'illegal', 'not their turn');
  assert.equal(validState(s), true);
});

test('a game to the end: three summits win, endedAt is set, rematch rolls for first again; a corrupt stored game is refused', async () => {
  const { id, r: first } = await started(2);
  let r = first;
  const s = r.body.view.game.turn;
  // Start the active seat with two summits (columns 2 and 12) and one step to go in column 4, so the game ends in a few turns.
  const g0 = r.body.view.game, prog = g0.prog.map(x => [...x]), claimed = [...g0.claimed];
  prog[s][0] = H[0]; prog[s][10] = H[10]; prog[s][2] = H[2] - 1;
  claimed[0] = s; claimed[10] = s;
  await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.prog', json(?), '$.game.claimed', json(?)) WHERE id = ?")
    .bind(JSON.stringify(prog), JSON.stringify(claimed), id).run();
  r = ok(await poll(P[0], id));
  assert.deepEqual(summits(r.body.view.game), s === 0 ? [2, 0] : [0, 2]);
  for (let i = 0; i < 3000 && r.body.view.game.phase !== 'over'; i++) {
    const g = r.body.view.game, p = P[g.turn];
    if (g.phase === 'choose') {
      const o = options(g, g.dice), pick = (g.turn === s && o.find(x => x.cols.includes(2))) || o[0];
      r = ok(await act(p, id, { type: 'choose', n: g.n, cols: pick.cols }, r.body.version));
    } else if (climbersOut(g)) r = ok(await act(p, id, { type: 'stop', n: g.n }, r.body.version));
    else r = ok(await act(p, id, { type: 'roll' }, r.body.version));
  }
  const g = r.body.view.game;
  assert.equal(g.phase, 'over');
  assert.deepEqual([g.winner, r.body.view.room.phase, typeof r.body.view.room.endedAt, g.dice, g.last.k], [s, 'over', 'number', null, 'stop']);
  assert.ok(validState(g));
  assert.ok(summits(g)[s] >= 3);
  for (const t of ['roll', 'stop', 'firstRoll']) assert.equal((await act(P[s], id, { type: t, n: g.n }, r.body.version)).body.reason, 'illegal', `${t} after the end`);
  assert.equal((await act(P[s], id, { type: 'skip', seat: 1 - s }, r.body.version)).body.reason, 'illegal', 'nothing to skip once over');
  assert.equal((await act(P[0], id, { type: 'START' })).body.reason, 'started');
  r = ok(await act(P[0], id, { type: 'REMATCH' }));
  assert.deepEqual(r.body.view.room.rematch, [0]);
  r = ok(await act(P[1], id, { type: 'REMATCH' }));
  assert.deepEqual([r.body.view.game.rollOff.cur, r.body.view.room.rematch, r.body.view.room.endedAt, r.body.view.room.phase], [[null, null], [], null, 'game']);
  // A stored game that is not a game is refused, not played.
  await db.prepare("UPDATE rooms SET state = json_set(state, '$.game.rollOff.cur', json('[1]')) WHERE id = ?").bind(id).run();
  assert.equal((await act(P[0], id, { type: 'firstRoll' })).status, 503);
});

test('rematch refused before the end; leave from the lobby; the last one out closes the room', async () => {
  const c = ok(await create(P[0]));
  const id = c.body.id, code = c.body.view.room.code;
  assert.equal((await act(P[0], id, { type: 'REMATCH' })).body.reason, 'not_over');
  ok(await join(P[1], code));
  const left = ok(await act(P[1], id, { type: 'LEAVE' }));
  assert.deepEqual([left.body.view], [null]);
  assert.equal((await poll(P[1], id)).status, 404, 'no longer seated');
  assert.deepEqual((await poll(P[0], id)).body.view.room.seats.map(s => s.name), ['Host']);
  ok(await join(P[1], code));
  ok(await act(P[1], id, { type: 'LEAVE' }));
  ok(await act(P[0], id, { type: 'LEAVE' }));
  assert.equal((await join(P[2], code)).status, 404, 'the room is gone');
});
