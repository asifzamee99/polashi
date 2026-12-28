// Plays real games over real sockets, checking every message each player receives.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { io } from 'socket.io-client';
import { buildServer } from '../server/index.js';

let server;
let url;
before(async () => {
  server = buildServer({ pace: 0.004, limits: false });
  await new Promise((r) => server.http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.http.address().port}`;
});
after(() => server.io.close());

class Client {
  constructor(transports) {
    this.socket = io(url, { forceNew: true, ...(transports && { transports }) });
    this.states = [];
    this.waiters = [];
    this.events = [];
    this.socket.on('state', (s) => {
      this.states.push(s);
      this.waiters = this.waiters.filter((w) => !w(s));
    });
    for (const e of ['kicked', 'closed', 'left']) this.socket.on(e, () => this.events.push(e));
  }
  get state() { return this.states.at(-1); }
  send(event, data = {}) { return this.socket.timeout(3000).emitWithAck(event, data); }
  until(check) {
    if (this.state && check(this.state)) return Promise.resolve(this.state);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`stuck in ${this.state?.phase}`)), 5000);
      this.waiters.push((s) => check(s) && (clearTimeout(t), resolve(s), true));
    });
  }
}

async function table(n) {
  const clients = Array.from({ length: n }, (_, i) =>
    new Client(i === 0 ? ['polling'] : i === 1 ? ['websocket'] : undefined));
  const made = await clients[0].send('room:create', { name: 'হোস্ট' });
  assert.ok(made.ok);
  clients[0].token = made.token;
  for (let i = 1; i < n; i++) {
    const res = await clients[i].send('room:join', { code: made.code, name: `Player ${i}` });
    assert.ok(res.ok, res.error);
    clients[i].token = res.token;
  }
  return { clients, code: made.code };
}

/** What a message may reveal, given who received it. `truth` is the server's own copy. */
function audit(state, truth) {
  const { game, me, phase } = state;
  if (!game) return;
  const role = truth.get(me);
  const isEic = (r) => r === 'mirJafar' || r === 'conspirator';
  assert.equal(game.my.role, role);
  if (role === 'loyalist') assert.equal(game.my.eic, null);
  else {
    const expected = [...truth].filter(([id, r]) => id !== me && isEic(r)).map(([id]) => id);
    assert.deepEqual([...game.my.eic].sort(), expected.sort());
  }
  // Role names may appear once (their own) until the game is over.
  if (phase !== 'over') {
    assert.equal(game.over, undefined);
    const words = JSON.stringify(state).match(/mirMadan|mirJafar|loyalist|conspirator/g);
    assert.deepEqual(words, [role]);
  }
  // Nothing about a vote in progress beyond who is done and my own choice.
  if (phase === 'vote') {
    const open = game.proposals.some((p) => `${p.chapter}.${p.attempt}` === game.turn);
    assert.equal(open, false);
    assert.equal('votes' in game, false);
  }
  if (phase === 'mission') {
    for (const key of ['cards', 'pile', 'reveal']) assert.equal(key in game, false);
    assert.ok(game.done.every((d) => typeof d === 'string'));
  }
  // Finished chapters hold a pile and a team, and never a link between the two.
  for (const c of game.chapters) {
    assert.deepEqual(Object.keys(c).sort(), ['betrayals', 'chapter', 'pile', 'successes', 'team', 'winner']);
    assert.ok(c.pile.every((card) => card === 'success' || card === 'betrayal'));
  }
  assert.equal(JSON.stringify(state).includes('token'), false);
}

async function playGame(n, betrayRate) {
  const { clients, code } = await table(n);
  const [host] = clients;
  assert.ok((await host.send('host:start')).ok);
  await host.until((s) => s.phase === 'reveal');
  const truth = new Map(server.store.get(code).game.roles);

  await Promise.all(clients.map((c) => c.until((s) => s.phase === 'reveal')));
  await Promise.all(clients.map((c) => c.send('game:ready')));

  let refused = 0;
  for (let guard = 0; guard < 200; guard++) {
    const s = await host.until((x) => ['propose', 'vote', 'mission', 'assassinate', 'over'].includes(x.phase));
    if (s.phase === 'over') break;
    const key = `${s.phase}${s.game.turn}`;
    const { game } = s;
    const of = (id) => clients.find((c) => c.state.me === id);
    if (s.phase === 'propose') {
      const team = [...game.order].sort(() => Math.random() - 0.5).slice(0, game.teamSize);
      assert.ok((await of(game.senapatiId).send('game:propose', { team })).ok);
    } else if (s.phase === 'vote') {
      await Promise.all(clients.map((c) =>
        c.send('game:vote', { approve: Math.random() < 0.7, turn: game.turn })));
    } else if (s.phase === 'mission') {
      for (const id of game.team) {
        const c = of(id);
        const eic = ['mirJafar', 'conspirator'].includes(truth.get(id));
        if (!eic) {
          const res = await c.send('game:card', { card: 'betrayal', turn: game.turn });
          assert.equal(res.code, 'LOYAL');
          refused++;
        }
        const card = eic && Math.random() < betrayRate ? 'betrayal' : 'success';
        assert.ok((await c.send('game:card', { card, turn: game.turn })).ok);
      }
    } else {
      for (const c of clients) {
        const role = truth.get(c.state.me);
        const target = [...truth].find(([, r]) => r === 'loyalist')[0];
        if (role !== 'mirJafar') {
          assert.equal((await c.send('game:accuse', { id: target })).code, 'NOT_MIR_JAFAR');
        }
      }
      const jafar = clients.find((c) => truth.get(c.state.me) === 'mirJafar');
      const target = [...truth].find(([, r]) => r === 'mirMadan')[0];
      assert.ok((await jafar.send('game:accuse', { id: target })).ok);
    }
    await host.until((x) => `${x.phase}${x.game.turn}` !== key);
  }
  await Promise.all(clients.map((c) => c.until((s) => s.phase === 'over')));
  let seen = 0;
  for (const c of clients) for (const s of c.states) { audit(s, truth); seen++; }
  assert.deepEqual(new Map(Object.entries(host.state.game.over.roles)), truth);

  assert.ok((await host.send('host:lobby')).ok);
  await Promise.all(clients.map((c) => c.until((s) => s.phase === 'lobby')));
  assert.equal(host.state.players.length, n);
  clients.forEach((c) => c.socket.close());
  return { seen, refused };
}

for (let n = 5; n <= 10; n++) {
  test(`${n} players: complete games with no secret in any message`, async () => {
    for (const rate of [0, 0.5, 1]) {
      const { seen, refused } = await playGame(n, rate);
      assert.ok(seen > n * 5);
      assert.ok(refused >= 0);
    }
  });
}

test('a dropped player comes back to the same role, vote and seat', async () => {
  const { clients, code } = await table(5);
  const [host, , , , last] = clients;
  await host.send('host:start');
  for (const c of clients) await c.until((s) => s.phase === 'reveal');
  await host.send('host:forceReady');
  const s = await host.until((x) => x.phase === 'propose');
  const boss = clients.find((c) => c.state.me === s.game.senapatiId);
  await boss.send('game:propose', { team: s.game.order.slice(0, 2) });
  await last.until((x) => x.phase === 'vote');
  await last.send('game:vote', { approve: false, turn: '1.1' });
  const old = last.state;
  last.socket.disconnect();
  await host.until((x) => x.players.find((p) => p.id === old.me).online === false);

  const back = new Client();
  assert.equal((await back.send('room:resume', { code, token: 'guess' })).code, 'NO_SEAT');
  assert.ok((await back.send('room:resume', { code, token: last.token })).ok);
  const now = await back.until((x) => x.phase === 'vote');
  assert.equal(now.me, old.me);
  assert.deepEqual(now.game.my, old.game.my);
  assert.equal(now.game.myVote, false);
  assert.equal((await back.send('game:vote', { approve: true, turn: '1.1' })).code, 'ALREADY_VOTED');
  const late = new Client();
  assert.equal((await late.send('room:join', { code, name: 'Late' })).code, 'IN_PROGRESS');
  [...clients, back, late].forEach((c) => c.socket.close());
});

test('host tools: kick, handover, absent Senapati, and only for the host', async () => {
  const { clients, code } = await table(6);
  const [host, b, c] = clients;
  assert.equal((await b.send('host:kick', { id: c.state.me })).code, 'NOT_HOST');
  assert.ok((await host.send('host:kick', { id: c.state.me })).ok);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(c.events, ['kicked']);
  assert.equal((await c.send('host:start')).code, 'NO_SEAT');
  assert.ok((await host.send('host:transfer', { id: b.state.me })).ok);
  assert.equal((await host.send('host:start')).code, 'NOT_HOST');
  assert.ok((await b.send('host:start')).ok);
  await b.send('host:forceReady');

  const { game } = server.store.get(code);
  game.senapatiIndex = game.order.indexOf(host.state.me);
  assert.equal((await b.send('host:skipSenapati')).code, 'ONLINE');
  await host.send('room:leave');
  assert.ok((await b.send('host:skipSenapati')).ok);
  assert.equal(game.failedProposals, 0);
  assert.equal(game.order[game.senapatiIndex], b.state.me);
  await b.send('host:lobby');
  assert.equal(b.state.players.length, 4, 'the player who left is gone from the lobby');
  clients.forEach((x) => x.socket.close());
});

test('malformed messages do not hurt the server', async () => {
  const c = new Client();
  for (const event of ['room:create', 'room:join', 'room:resume', 'room:peek', 'game:vote', 'host:kick']) {
    for (const junk of [null, 5, 'x', [], { name: {}, code: {}, token: [] }]) {
      const res = await c.send(event, junk);
      assert.equal(res.ok, false);
      assert.notEqual(res.code, 'SERVER', `${event} ${JSON.stringify(junk)}`);
    }
  }
  c.socket.emit('room:create'); // no payload, no callback
  assert.equal((await fetch(`${url}/health`)).status, 200);
  c.socket.close();
});
