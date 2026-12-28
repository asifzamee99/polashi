// The Spy variant: three checks, after chapters 2, 3 and 4.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../server/game.js';
import { defaultOptions } from '../server/rules.js';
import { viewFor } from '../server/view.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const side = (game, f) => game.order.filter((id) => g.factionOf(game, id) === f);

function start(n = 7, spy = true) {
  const game = g.createGame(ids(n), { ...defaultOptions(), spy });
  g.forceReady(game);
  return game;
}

function chapter(game, winner) {
  const size = g.teamSize(game);
  const traitors = side(game, 'eic').slice(0, winner === 'eic' ? 2 : 0);
  const team = [...traitors, ...side(game, 'nawab'), ...side(game, 'eic').slice(traitors.length)].slice(0, size);
  g.proposeTeam(game, g.senapatiId(game), team);
  const turn = g.turnKey(game);
  game.order.forEach((id) => g.castVote(game, id, true, turn));
  g.advance(game);
  team.forEach((id) => g.playCard(game, id, traitors.includes(id) ? 'betrayal' : 'success', turn));
  g.advance(game);
}

function check(game, target) {
  const spy = game.spy.holder;
  g.spyChoose(game, spy, target);
  g.spyReturn(game, target, g.factionOf(game, target));
  g.spyDone(game, spy);
}
const free = (game) => game.order.filter((id) => !game.spy.spies.includes(id));

test('the first Spy sits to the right of the first Senapati', () => {
  for (let i = 0; i < 50; i++) {
    const game = g.createGame(ids(8), { ...defaultOptions(), spy: true });
    // The token goes left, so the Senapati comes straight after the Spy.
    const after = game.order[(game.order.indexOf(game.spy.holder) + 1) % 8];
    assert.equal(after, g.senapatiId(game));
  }
});

test('three checks after chapters 2, 3 and 4, and the job moves on each time', () => {
  const game = start();
  const first = game.spy.holder;
  chapter(game, 'nawab');
  assert.equal(game.phase, 'propose', 'no check after chapter 1');
  chapter(game, 'eic');
  assert.equal(game.phase, 'spyChoose');

  const second = free(game)[0];
  check(game, second);
  assert.equal(game.phase, 'propose');
  assert.equal(game.spy.holder, second);
  chapter(game, 'nawab');
  assert.equal(game.phase, 'spyChoose');

  // The new Spy cannot go back to the first one, nor check themselves.
  assert.throws(() => g.spyChoose(game, second, first), { code: 'WAS_SPY' });
  assert.throws(() => g.spyChoose(game, second, second), { code: 'WAS_SPY' });
  const third = free(game)[0];
  check(game, third);
  chapter(game, 'eic');
  assert.equal(game.phase, 'spyChoose');
  assert.throws(() => g.spyChoose(game, third, first), { code: 'WAS_SPY' });
  assert.throws(() => g.spyChoose(game, third, second), { code: 'WAS_SPY' });
  check(game, free(game)[0]);

  assert.deepEqual(game.spy.spies, [first, second, third], 'never more than three Spies');
  assert.equal(game.spy.holder, null);
  assert.deepEqual(game.spy.checks.map((c) => c.chapter), [2, 3, 4]);
  assert.equal(game.chapter, 5);
  chapter(game, 'nawab');
  assert.equal(game.phase, 'assassinate');
});

test('no check once the game is decided', () => {
  const game = start();
  chapter(game, 'nawab');
  chapter(game, 'nawab');
  check(game, free(game)[0]);
  chapter(game, 'nawab');
  assert.equal(game.phase, 'assassinate');
});

test('without the variant there are no checks', () => {
  const game = start(7, false);
  chapter(game, 'nawab');
  chapter(game, 'eic');
  assert.equal(game.phase, 'propose');
  assert.equal(game.spy, null);
});

test('only the Spy chooses, only the target answers, and the answer is true', () => {
  const game = start();
  chapter(game, 'nawab');
  chapter(game, 'eic');
  const spy = game.spy.holder;
  const [target, bystander] = free(game);
  assert.throws(() => g.spyChoose(game, bystander, target), { code: 'NOT_SPY' });
  assert.throws(() => g.spyChoose(game, spy, 'nobody'), { code: 'BAD_TARGET' });
  g.spyChoose(game, spy, target);
  const truth = g.factionOf(game, target);
  assert.throws(() => g.spyReturn(game, bystander, truth), { code: 'NOT_TARGET' });
  assert.throws(() => g.spyReturn(game, target, truth === 'eic' ? 'nawab' : 'eic'), { code: 'WRONG_LOYALTY' });
  assert.throws(() => g.spyReturn(game, target, undefined), { code: 'WRONG_LOYALTY' });
  g.spyReturn(game, target, truth);
  assert.throws(() => g.spyDone(game, bystander), { code: 'NOT_SPY' });

  // Everybody sees who was checked. Only the Spy sees the answer, now and later.
  const room = {
    code: 'TEST', hostId: 'p0', options: game.options, game,
    players: new Map(game.order.map((id) => [id, { id, name: id, sockets: new Set() }])),
  };
  for (const phase of ['spyLook', 'propose']) {
    assert.equal(game.phase, phase);
    for (const id of game.order) {
      const { spy: open, my } = viewFor(room, id).game;
      assert.deepEqual(open.checks, [{ chapter: 2, spyId: spy, targetId: target }]);
      assert.deepEqual(my.checks, id === spy ? [{ chapter: 2, targetId: target, faction: truth }] : []);
    }
    if (phase === 'spyLook') g.spyDone(game, spy);
  }
});

test('someone who is offline does not stop the game', () => {
  const game = start();
  chapter(game, 'nawab');
  chapter(game, 'eic');
  const spy = game.spy.holder;
  g.spySkip(game); // the Spy is away: this check is lost, the job is not
  assert.equal(game.phase, 'propose');
  assert.equal(game.spy.holder, spy);
  chapter(game, 'nawab');
  const target = free(game)[0];
  g.spyChoose(game, spy, target);
  g.spySkip(game); // the target is away: the true card goes back without them
  assert.equal(game.phase, 'spyLook');
  assert.equal(game.spy.checks[0].faction, g.factionOf(game, target));
  assert.throws(() => g.spySkip(game), { code: 'WRONG_PHASE' });
});
