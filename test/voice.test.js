// Voice chat, up to the edge of Cloudflare: a small fake stands in for its API here.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { io } from 'socket.io-client';
import { buildServer } from '../server/index.js';
import { createMeter } from '../server/meter.js';
import { createVoice } from '../server/voice.js';

const SECRET = 'top-secret-value';
const SDP = 'v=0\r\nfake';
let calls = [];
let usageCalls = [];
let broken = false;
let cloudflare;
let used = 0; // GB, as Cloudflare would report it
let usageAnswer = null; // or something else it might say
let usageApi;
let game;
let url;

before(async () => {
  let n = 0;
  cloudflare = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    if (req.url === '/graphql') {
      usageCalls.push({ auth: req.headers.authorization, ...body.variables });
      const groups = (gb) => (gb ? [{ sum: { egressBytes: gb * 1e9 } }] : []); // no traffic means no groups
      const [status, data] = usageAnswer ?? [200, { data: { viewer: { accounts: [{ voice: groups(used), relay: [] }] } }, errors: null }];
      return res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    }
    calls.push({ method: req.method, path: req.url, auth: req.headers.authorization, body });
    const send = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (broken) return send(500, { errorCode: 'internal_error', errorDescription: 'no' });
    if (req.url.endsWith('/sessions/new')) return send(201, { sessionId: `session-${++n}` });
    if (req.url.endsWith('/tracks/new') && body.sessionDescription) {
      return send(200, { sessionDescription: { type: 'answer', sdp: 'v=0 answer' }, tracks: body.tracks });
    }
    if (req.url.endsWith('/tracks/new')) {
      return send(200, {
        requiresImmediateRenegotiation: true,
        sessionDescription: { type: 'offer', sdp: 'v=0 offer' },
        tracks: body.tracks.map((t, i) => ({ ...t, mid: String(i + 1) })),
      });
    }
    return send(200, { tracks: body?.tracks });
  });
  await new Promise((r) => cloudflare.listen(0, '127.0.0.1', r));
  const api = `http://127.0.0.1:${cloudflare.address().port}/v1`;
  usageApi = `http://127.0.0.1:${cloudflare.address().port}/graphql`;
  const meter = createMeter({ accountId: 'acc', token: 'usage-token', limitGb: 500, api: usageApi, freshMs: 0, staleMs: 100 });
  game = buildServer({ limits: false, meterMs: 40, voice: createVoice({ appId: 'app', appSecret: SECRET, meter, api, graceMs: 80, maxMembers: 4 }) });
  await new Promise((r) => game.http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${game.http.address().port}`;
});
after(() => {
  game.io.close();
  cloudflare.close();
});

const pause = (ms = 25) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor() {
    this.socket = io(url, { forceNew: true });
    this.heard = [];
    this.events = [];
    this.socket.on('voice', (v) => { this.voice = v; });
    this.socket.on('state', (s) => { this.state = s; });
    this.socket.on('voice:stopped', () => this.events.push('stopped'));
    this.socket.on('voice:replaced', () => this.events.push('replaced'));
    this.socket.onAny((...args) => this.heard.push(JSON.stringify(args)));
  }
  async send(event, data = {}) {
    const res = await this.socket.timeout(3000).emitWithAck(event, data);
    this.heard.push(JSON.stringify(res));
    return res;
  }
  async talk() {
    const res = await this.send('voice:join', { sdp: SDP, mid: '0' });
    if (res.ok) await this.send('voice:ready');
    return res;
  }
  get id() { return this.state.me; }
}

async function table(names) {
  const clients = names.map(() => new Client());
  const { code, token } = await clients[0].send('room:create', { name: names[0] });
  clients[0].token = token;
  for (let i = 1; i < names.length; i++) {
    clients[i].token = (await clients[i].send('room:join', { code, name: names[i] })).token;
  }
  await pause();
  return { clients, code };
}
const close = (clients) => clients.forEach((c) => c.socket.close());

test('players in a room can hear each other, and the secret stays on the server', async () => {
  calls = [];
  const { clients } = await table(['A', 'B', 'C']);
  const [a, b, c] = clients;
  assert.deepEqual(a.voice, { available: true, members: [] });
  assert.equal((await a.talk()).sdp, 'v=0 answer');
  await b.talk();
  await pause();
  assert.deepEqual(c.voice.members.map((m) => m.id), [a.id, b.id], 'everyone sees who is talking, in or out of the call');

  const heard = await b.send('voice:listen', { ids: [a.id, b.id, c.id, 'nobody'] });
  assert.deepEqual(heard.tracks.map((t) => t.id), [a.id], 'not myself, not people outside the call');
  assert.equal(heard.sdp, 'v=0 offer');
  assert.ok((await b.send('voice:answer', { sdp: SDP })).ok);
  assert.ok(calls.at(-1).path.endsWith('/renegotiate'));

  await a.send('voice:mute', { muted: true });
  await pause();
  assert.equal(b.voice.members.find((m) => m.id === a.id).muted, true);

  assert.ok(calls.every((x) => x.auth === `Bearer ${SECRET}`));
  for (const client of clients) {
    const all = client.heard.join();
    assert.equal(all.includes(SECRET), false);
    assert.doesNotMatch(all, /session-\d|mic-[0-9a-f]/, 'browsers never learn a Cloudflare session or track');
  }
  close(clients);
});

test('nobody can listen in from another room, or without joining', async () => {
  const one = await table(['A', 'B']);
  const two = await table(['X']);
  await one.clients[0].talk();
  await two.clients[0].talk();
  const spying = await two.clients[0].send('voice:listen', { ids: [one.clients[0].id] });
  assert.deepEqual(spying.tracks, []);
  assert.equal((await one.clients[1].send('voice:listen', { ids: [one.clients[0].id] })).code, 'NOT_IN_VOICE');
  const outsider = new Client();
  assert.equal((await outsider.send('voice:join', { sdp: SDP, mid: '0' })).code, 'NO_SEAT');
  close([...one.clients, ...two.clients, outsider]);
  await pause(120);
});

test('a removed player is cut off from the call at once', async () => {
  const { clients } = await table(['A', 'B']);
  const [a, b] = clients;
  await a.talk();
  await b.talk();
  await b.send('voice:listen', { ids: [a.id] });
  calls = [];
  await a.send('host:kick', { id: b.id });
  await pause();
  assert.deepEqual(a.voice.members.map((m) => m.id), [a.id]);
  const cut = calls.find((x) => x.path.endsWith('/tracks/close'));
  assert.equal(cut.body.force, true);
  assert.deepEqual(cut.body.tracks.map((t) => t.mid).sort(), ['0', '1'], 'both what they said and what they heard');
  close(clients);
  await pause(120);
});

test('a short dropout keeps the call; a long one ends it', async () => {
  const { clients, code } = await table(['A', 'B']);
  const [a, b] = clients;
  const { key } = await a.talk();
  a.socket.disconnect();
  await pause(30);
  assert.equal(b.voice.members.length, 1, 'still in the call');
  const back = new Client();
  await back.send('room:resume', { code, token: a.token });
  assert.equal((await back.send('voice:reclaim', { key: 'wrong' })).code, 'NOT_IN_VOICE');
  assert.ok((await back.send('voice:reclaim', { key })).ok);
  await pause(120);
  assert.equal(b.voice.members.length, 1, 'the clock was stopped');
  back.socket.disconnect();
  await pause(150);
  assert.equal(b.voice.members.length, 0);
  close([b]);
});

test('a second tab takes the call over from the first', async () => {
  const { clients, code } = await table(['A']);
  await clients[0].talk();
  const tab = new Client();
  await tab.send('room:resume', { code, token: clients[0].token });
  await tab.send('voice:leave');
  assert.equal(clients[0].voice.members.length, 1, 'a tab that is not in the call cannot end it');
  await tab.talk();
  await pause();
  assert.deepEqual(clients[0].events, ['replaced']);
  assert.equal(tab.voice.members.length, 1);
  close([...clients, tab]);
  await pause(120);
});

test('trouble at Cloudflare, bad input and a full server all fail politely', async () => {
  const { clients } = await table(['A', 'B', 'C', 'D', 'E']);
  const [a] = clients;
  for (const bad of [{}, { sdp: 5, mid: '0' }, { sdp: SDP }, { sdp: `v=0${'x'.repeat(81_000)}`, mid: '0' }]) {
    assert.equal((await a.send('voice:join', bad)).code, 'BAD_VOICE');
  }
  broken = true;
  const log = console.error;
  console.error = () => {};
  assert.equal((await a.talk()).code, 'VOICE_DOWN');
  console.error = log;
  broken = false;
  assert.equal(a.voice.members.length, 0);
  for (const c of clients.slice(0, 4)) assert.ok((await c.talk()).ok);
  assert.equal((await clients[4].talk()).code, 'VOICE_FULL');
  close(clients);
  await pause(120);
});

test('without keys, voice is simply off', async () => {
  const off = createVoice({});
  assert.equal(off.enabled, false);
  await assert.rejects(() => off.join({}, 'p', {}, { sdp: SDP, mid: '0' }, () => true), { code: 'NO_VOICE' });
});

/** Runs something with the server's complaints about Cloudflare kept out of the test output. */
async function quietly(run) {
  const log = console.error;
  console.error = () => {};
  try { return await run(); } finally { console.error = log; }
}

test('voice stops for everyone at the limit, and the game goes on', async () => {
  const { clients } = await table(['A', 'B', 'C']);
  const [a, b, c] = clients;
  used = 499.9;
  await a.talk();
  await b.talk();
  await b.send('voice:listen', { ids: [a.id] });
  await pause(100);
  assert.equal(a.voice.members.length, 2, 'just below the limit nothing happens');
  calls = [];
  used = 500;
  await pause(100);
  assert.equal(c.voice.members.length, 0, 'the calls have ended');
  assert.deepEqual([a.events, b.events], [['stopped'], ['stopped']]);
  assert.equal(calls.filter((x) => x.path.endsWith('/tracks/close') && x.body.force).length, 2, 'cut at Cloudflare too');
  calls = [];
  assert.equal((await a.talk()).code, 'VOICE_SPENT');
  assert.equal(calls.length, 0, 'nothing new is opened');
  assert.ok((await a.send('host:transfer', { id: b.id })).ok, 'the room itself carries on');
  used = 12;
  assert.ok((await a.talk()).ok, 'it opens again once older traffic no longer counts');
  assert.equal(usageCalls.at(-1).auth, 'Bearer usage-token');
  assert.equal(usageCalls.at(-1).account, 'acc');
  assert.ok(Math.abs(Date.now() - 31 * 86_400_000 - Date.parse(usageCalls.at(-1).since)) < 5000, 'a whole billing month');
  const health = await (await fetch(`${url}/health`)).json();
  assert.deepEqual(health.voiceUsage, { usedGb: 12, stopsAtGb: 500 });
  assert.ok(!JSON.stringify(health).includes('token'));
  used = 0;
  close(clients);
  await pause(120);
});

test('when the usage cannot be read, voice ends instead of running unwatched', async () => {
  const { clients } = await table(['A', 'B']);
  const [a, b] = clients;
  await quietly(async () => {
    await a.talk();
    for (const answer of [
      [403, { errors: [{ message: 'not allowed' }] }],
      [200, { data: null, errors: [{ message: 'Account not found' }] }],
      [200, { data: { viewer: { accounts: [] } }, errors: null }],
      [200, { data: { viewer: { accounts: [{ voice: [{ sum: {} }], relay: [] }] } }, errors: null }],
    ]) {
      usageAnswer = answer;
      const fresh = createMeter({ accountId: 'acc', token: 't', api: usageApi });
      await assert.rejects(() => fresh.check(), { code: 'VOICE_UNMETERED' });
    }
    await pause(30);
    assert.equal(b.voice.members.length, 1, 'one failed reading ends nothing');
    await pause(220);
    assert.equal(b.voice.members.length, 0);
    assert.deepEqual(a.events, ['stopped']);
    assert.equal((await b.talk()).code, 'VOICE_UNMETERED');
    usageAnswer = null;
  });
  assert.ok((await b.talk()).ok);
  close(clients);
  await pause(120);
});

test('no setting can switch the limit off', async () => {
  for (const [limitGb, stops] of [[NaN, 500], [0, 500], [-5, 500], [Infinity, 800], [5000, 800], [200, 200]]) {
    assert.equal(createMeter({ accountId: 'a', token: 't', limitGb }).status().stopsAtGb, stops);
  }
  assert.equal(createVoice({ appId: 'app', appSecret: 's' }).enabled, false, 'no meter, no voice');
  assert.equal(createVoice({ appId: 'app', appSecret: 's', meter: createMeter({ accountId: 'a' }) }).enabled, false);
});
