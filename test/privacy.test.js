// Nothing on anyone's screen may point to another player's identity, beyond the rules of the night.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shuffle } from '../server/deal.js';
import * as g from '../server/game.js';
import { viewFor } from '../server/view.js';
import { expectedKnowledge } from './oracle.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const ALL = { mohanLal: true, raiDurlabh: true, umichand: true, ghosetiBegum: true, spy: true };
const roomOf = (game) => ({
  code: 'TEST', hostId: 'p0', options: game.options, game,
  players: new Map(game.order.map((id) => [id, { id, name: `Name ${id}`, sockets: new Set([1]) }])),
});

// Everything that may be sent. A new field has to be added here on purpose.
const PUBLIC = [
  'order', 'options', 'factions', 'chapter', 'attempt', 'turn', 'teamSize', 'track',
  'failedProposals', 'maxFailed', 'senapatiId', 'team', 'proposals', 'chapters', 'spy',
];
const EXTRA = {
  reveal: ['waiting'], vote: ['done', 'myVote'], mission: ['waiting'], missionResult: ['reveal'], over: ['over'],
};
const MINE = ['stage', 'character', 'faction', 'power', 'known', 'checks'];

/** The part of a view that is the same table for everybody. */
function shared(game, me) {
  const view = structuredClone(viewFor(roomOf(game), me));
  delete view.me;
  delete view.game.my;
  delete view.game.myVote;
  if (view.game.reveal) delete view.game.reveal.elapsedMs;
  return view;
}

function inspect(game) {
  const { phase } = game;
  for (const me of game.order) {
    const view = viewFor(roomOf(game), me).game;
    assert.deepEqual(Object.keys(view).sort(), [...PUBLIC, 'my', ...(EXTRA[phase] ?? [])].sort(), phase);
    assert.deepEqual(Object.keys(view.my).sort(), [...MINE, ...(phase === 'mission' ? ['played'] : [])].sort());
    if (view.my.known) {
      const allowed = expectedKnowledge(game.characters, game.options, me).sort();
      assert.deepEqual(view.my.known.map((k) => [k.id, k.as]).sort(), allowed);
    }
    // Apart from their own corner, every player is sent the same thing.
    assert.deepEqual(shared(game, me), shared(game, game.order[0]));
  }
  if (phase === 'over') return;
  // Deal the characters again and leave all else alone: the shared part must not change at all.
  // So it cannot hold any trace of who is who.
  for (let i = 0; i < 5; i++) {
    const cards = shuffle([...game.characters.values()]);
    const other = { ...game, characters: new Map(game.order.map((id, k) => [id, cards[k]])) };
    assert.deepEqual(shared(other, 'p0'), shared(game, 'p0'), `${phase} depends on who is who`);
  }
}

test('in every phase, the shared screen holds no trace of who is who', () => {
  const seen = new Set();
  const look = (game) => {
    inspect(game);
    seen.add(game.phase);
  };
  for (let round = 0; round < 25; round++) {
    const game = g.createGame(ids(10), ALL);
    look(game);
    game.order.slice(0, 6).forEach((id) => [0, 1, 2].slice(0, 1 + (round % 3)).forEach((s) => g.nextRevealStage(game, id, s)));
    look(game);
    g.forceReady(game);
    for (let guard = 0; guard < 200 && game.phase !== 'over'; guard++) {
      look(game);
      const { phase } = game;
      const turn = g.turnKey(game);
      if (phase === 'propose') g.proposeTeam(game, g.senapatiId(game), shuffle(game.order).slice(0, g.teamSize(game)));
      else if (phase === 'vote') {
        for (const id of game.order) {
          g.castVote(game, id, Math.random() < 0.7, turn);
          look(game);
        }
      } else if (phase === 'mission') {
        for (const id of shuffle(game.team)) {
          const betray = g.factionOf(game, id) === 'eic' && Math.random() < 0.3;
          g.playCard(game, id, betray ? 'betrayal' : 'success', turn);
          look(game);
        }
      } else if (phase === 'spyChoose') {
        g.spyChoose(game, game.spy.holder, game.order.find((id) => !game.spy.spies.includes(id)));
      } else if (phase === 'spyReturn') g.spyReturn(game, game.spy.target, g.factionOf(game, game.spy.target));
      else if (phase === 'spyLook') g.spyDone(game, game.spy.holder);
      else if (phase === 'assassinate') {
        const jafar = game.order.find((id) => game.characters.get(id) === 'mirJafar');
        g.accuse(game, jafar, game.order.find((id) => g.factionOf(game, id) === 'nawab'));
      } else g.advance(game);
    }
    look(game);
  }
  assert.deepEqual([...seen].sort(), [
    'assassinate', 'missionResult', 'mission', 'over', 'propose', 'reveal', 'spyChoose', 'spyLook', 'spyReturn', 'vote', 'voteResult',
  ].sort());
});

test('votes stay hidden until the last one, then everyone sees every name with its vote', () => {
  const game = g.createGame(ids(7), { ...ALL, umichand: false });
  g.forceReady(game);
  g.proposeTeam(game, g.senapatiId(game), game.order.slice(0, 2));
  const cast = Object.fromEntries(game.order.map((id, i) => [id, i % 3 !== 0]));
  game.order.forEach((id, i) => {
    for (const me of game.order) {
      const view = viewFor(roomOf(game), me).game;
      assert.equal(view.proposals.length, 0, 'nothing is shown early');
      assert.equal(view.myVote, game.votes.get(me) ?? null);
    }
    g.castVote(game, id, cast[id], '1.1');
    if (i < 6) assert.equal(game.phase, 'vote');
  });
  for (const me of game.order) assert.deepEqual(viewFor(roomOf(game), me).game.proposals[0].votes, cast);
});
