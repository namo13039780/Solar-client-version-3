// End-to-end: real server process, real HTTP + Socket.IO clients.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';

const PORT = 39000 + Math.floor(Math.random() * 1000);
const BASE = `http://localhost:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-test-'));
let proc: ChildProcess;
let logs = '';

async function api(p: string, body?: object, token?: string) {
  const r = await fetch(BASE + '/api' + p, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() as any };
}

const allSockets: Socket[] = [];
function sock(token: string): Promise<Socket> {
  return new Promise((res, rej) => {
    const s = connect(BASE, { auth: { token }, transports: ['websocket'], forceNew: true });
    allSockets.push(s);
    s.once('connect', () => res(s));
    s.once('connect_error', rej);
  });
}
const emit = (s: Socket, ev: string, d: object) => new Promise<any>((res) => s.emit(ev, d, res));
const once = (s: Socket, ev: string) => new Promise<any>((res) => s.once(ev, res));

before(async () => {
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DB_FILE: path.join(dir, 't.db'), NODE_ENV: 'test' },
  });
  proc.stdout!.on('data', (d) => (logs += d));
  proc.stderr!.on('data', (d) => (logs += d));
  for (let i = 0; i < 100; i++) {
    if (logs.includes('server on')) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start: ' + logs);
});
after(() => { allSockets.forEach((s) => s.disconnect()); proc.kill(); });

const users: Record<string, { token: string; id: number }> = {};

test('register, login, validation', async () => {
  let r = await api('/auth/register', { username: 'ab', email: 'x@y.co', password: 'abc12345' });
  assert.equal(r.status, 400);
  r = await api('/auth/register', { username: 'alice', email: 'alice@example.com', password: 'short' });
  assert.equal(r.status, 400);
  for (const n of ['alice', 'โบ๊ท_99']) {
    r = await api('/auth/register', { username: n, email: `${encodeURIComponent(n).replace(/%/g, '')}@example.com`, password: 'secret123' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.coins, 500);
    assert.ok(!('pass_hash' in r.data.user));
    users[n] = { token: r.data.token, id: r.data.user.id };
  }
  r = await api('/auth/register', { username: 'ALICE', email: 'other@example.com', password: 'secret123' });
  assert.equal(r.status, 409);
  r = await api('/auth/login', { login: 'alice', password: 'wrongpass1' });
  assert.equal(r.status, 401);
  r = await api('/auth/login', { login: 'alice@example.com', password: 'secret123' });
  assert.equal(r.status, 200);
  r = await api('/me', undefined, 'garbage-token-garbage-token');
  assert.equal(r.status, 401);
});

test('password reset flow', async () => {
  const r = await api('/auth/forgot', { email: 'alice@example.com' });
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 300));
  const m = logs.match(/#reset=([A-Za-z0-9_-]+)/);
  assert.ok(m, 'reset link printed in dev mode');
  let rr = await api('/auth/reset', { token: m![1], password: 'newpass123' });
  assert.equal(rr.status, 200);
  rr = await api('/auth/reset', { token: m![1], password: 'another123' });
  assert.equal(rr.status, 400, 'token single-use');
  const old = await api('/me', undefined, users.alice.token);
  assert.equal(old.status, 401, 'sessions revoked after reset');
  const li = await api('/auth/login', { login: 'alice', password: 'newpass123' });
  users.alice.token = li.data.token;
});

test('economy: daily login, purchase validation, idempotency', async () => {
  const t = users.alice.token;
  let r = await api('/me/daily-login', {}, t);
  assert.equal(r.status, 200);
  assert.equal(r.data.user.coins, 600);
  r = await api('/me/daily-login', {}, t);
  assert.equal(r.status, 409);
  r = await api('/shop/buy-skin', { skinId: 'dragon_q', currency: 'coins', idempotencyKey: 'k-aaaaaaaa1' }, t);
  assert.equal(r.status, 400, 'insufficient coins');
  r = await api('/shop/buy-skin', { skinId: 'dragon_k', currency: 'coins', idempotencyKey: 'k-aaaaaaaa2' }, t);
  assert.equal(r.status, 400, 'gem-only skin');
  r = await api('/shop/buy-skin', { skinId: 'frost_p', currency: 'coins', idempotencyKey: 'k-aaaaaaaa3' }, t);
  assert.equal(r.status, 200);
  assert.equal(r.data.user.coins, 100);
  r = await api('/shop/buy-skin', { skinId: 'frost_p', currency: 'coins', idempotencyKey: 'k-aaaaaaaa3' }, t);
  assert.equal(r.status, 409);
  r = await api('/me/equip', { skins: { p: 'frost_p' } }, t);
  assert.equal(r.data.user.loadout.p, 'frost_p');
  r = await api('/me/equip', { skins: { p: 'dragon_p' } }, t);
  assert.equal(r.status, 403, 'cannot equip unowned');
  r = await api('/me/equip', { skins: { k: 'frost_p' } }, t);
  assert.equal(r.status, 400, 'role mismatch');
  r = await api('/me/equip', { boardTheme: 'dragon' }, t);
  assert.equal(r.status, 403, 'set bonus board locked');
  r = await api('/me/transactions', undefined, t);
  assert.equal(r.data.length, 2);
});

test('private room game: illegal moves rejected, checkmate, results persisted', async () => {
  const a = await sock(users.alice.token);
  const b = await sock(users['โบ๊ท_99'].token);
  const room = await emit(a, 'room:create', { tc: '5+0' });
  assert.ok(room.ok && /^[A-Z2-9]{6}$/.test(room.code));
  const sa = once(a, 'game:start'), sb = once(b, 'game:start');
  assert.ok((await emit(b, 'room:join', { code: room.code })).ok);
  const [ga, gb] = await Promise.all([sa, sb]);
  assert.equal(ga.id, gb.id);
  assert.notEqual(ga.you, gb.you);
  const W = ga.you === 'w' ? a : b, B = ga.you === 'w' ? b : a;
  const gameId = ga.id;

  let r = await emit(B, 'game:move', { gameId, from: 'e7', to: 'e5' });
  assert.equal(r.ok, false, 'not your turn');
  r = await emit(W, 'game:move', { gameId, from: 'e2', to: 'e5' });
  assert.equal(r.ok, false, 'illegal');

  // Fool's-mate-ish with a capture: 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6 4.Qxf7#
  const seq: [Socket, string, string][] = [[W, 'e2', 'e4'], [B, 'e7', 'e5'], [W, 'd1', 'h5'], [B, 'b8', 'c6'], [W, 'f1', 'c4'], [B, 'g8', 'f6']];
  for (const [s, f, t] of seq) assert.ok((await emit(s, 'game:move', { gameId, from: f, to: t })).ok);
  const moveEv = once(B, 'game:move');
  const endEv = once(B, 'game:end');
  assert.ok((await emit(W, 'game:move', { gameId, from: 'h5', to: 'f7' })).ok);
  const mv = await moveEv;
  assert.equal(mv.san, 'Qxf7#');
  assert.equal(mv.captured, 'p');
  assert.ok(mv.fx.attacker && mv.fx.victim);
  const end = await endEv;
  assert.equal(end.reason, 'checkmate');
  assert.equal(end.result, '1-0');

  const winnerToken = ga.you === 'w' ? users.alice.token : users['โบ๊ท_99'].token;
  const me = await api('/me', undefined, winnerToken);
  assert.equal(me.data.wins, 1);
  assert.equal(me.data.rating, 1000, 'friendly games are unrated');
  const h = await api('/me/history', undefined, winnerToken);
  assert.equal(h.data[0].reason, 'checkmate');
  const ms = await api('/me/missions', undefined, winnerToken);
  assert.equal(ms.data.find((m: any) => m.id === 'win1').progress, 1);
  assert.equal(ms.data.find((m: any) => m.id === 'friend1').progress, 1);
  const cl = await api('/me/missions/claim', { missionId: 'win1' }, winnerToken);
  assert.equal(cl.status, 200);
  a.disconnect(); b.disconnect();
});

test('ranked matchmaking, draw offer, resign, reconnection, rating', async () => {
  let a = await sock(users.alice.token);
  const b = await sock(users['โบ๊ท_99'].token);
  const sa = once(a, 'game:start'), sb = once(b, 'game:start');
  assert.ok((await emit(a, 'queue:join', { mode: 'ranked', tc: '3+2' })).ok);
  assert.ok((await emit(b, 'queue:join', { mode: 'ranked', tc: '3+2' })).ok);
  const [ga] = await Promise.all([sa, sb]);
  assert.equal(ga.mode, 'ranked');
  const gameId = ga.id;
  const W = ga.you === 'w' ? a : b, B = ga.you === 'w' ? b : a;
  assert.ok((await emit(W, 'game:move', { gameId, from: 'd2', to: 'd4' })).ok);
  assert.ok((await emit(B, 'game:move', { gameId, from: 'd7', to: 'd5' })).ok);

  const drawSeen = once(B, 'game:draw');
  assert.ok((await emit(W, 'game:draw', { gameId, action: 'offer' })).ok);
  assert.equal((await drawSeen).by, 'w');
  assert.ok((await emit(B, 'game:draw', { gameId, action: 'decline' })).ok);

  // Alice drops and reconnects: game resumes with the same state.
  a.disconnect();
  a = await sock(users.alice.token);
  const resumed = await once(a, 'game:start');
  assert.equal(resumed.id, gameId);
  assert.equal(resumed.moves.length, 2);
  assert.ok(resumed.resumed);

  const end = once(a, 'game:end');
  assert.ok((await emit(a, 'game:resign', { gameId })).ok);
  const e = await end;
  assert.equal(e.reason, 'resign');
  const aliceColor = resumed.you;
  assert.equal(e.outcomes[aliceColor].ratingDelta < 0, true);
  const me = await api('/me', undefined, users.alice.token);
  assert.ok(me.data.rating < 1000);
  const lb = await api('/leaderboard', undefined, users.alice.token);
  assert.equal(lb.data.length, 2);
  a.disconnect(); b.disconnect();
});

test('challenge by username: decline + accept', async () => {
  const a = await sock(users.alice.token);
  const b = await sock(users['โบ๊ท_99'].token);
  const inc = once(b, 'challenge:incoming');
  const c = await emit(a, 'challenge:send', { username: 'โบ๊ท_99', tc: '10+0' });
  assert.ok(c.ok, JSON.stringify(c));
  const got = await inc;
  assert.equal(got.from.username, 'alice');
  const upd = once(a, 'challenge:update');
  await emit(b, 'challenge:respond', { id: got.id, accept: false });
  assert.equal((await upd).status, 'declined');

  const inc2 = once(b, 'challenge:incoming');
  await emit(a, 'challenge:send', { username: 'โบ๊ท_99', tc: '10+0' });
  const got2 = await inc2;
  const started = once(a, 'game:start');
  assert.ok((await emit(b, 'challenge:respond', { id: got2.id, accept: true })).ok);
  const g = await started;
  assert.equal(g.mode, 'friendly');
  const r = await emit(a, 'challenge:send', { username: 'nobody_here', tc: '10+0' });
  assert.equal(r.ok, false);
  await emit(a, 'game:resign', { gameId: g.id }); // aborted (no moves)
  a.disconnect(); b.disconnect();
});
