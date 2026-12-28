// Who is dealt which card, and what each card lets its player know.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../server/game.js';
import { knowledgeOf } from '../server/reveal.js';
import { CHARACTERS, FACTIONS, OPTIONAL_POWERS, overfullSide } from '../server/rules.js';
import { viewFor } from '../server/view.js';
import { expectedKnowledge } from './oracle.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);

const combinations = Array.from({ length: 16 }, (_, bits) =>
  Object.fromEntries([...OPTIONAL_POWERS.map((c, i) => [c, Boolean(bits & (1 << i))]), ['spy', false]]));

test('ten characters: six for the Nawab, four for the Company', () => {
  const sides = Object.values(CHARACTERS);
  assert.equal(sides.filter((s) => s === 'nawab').length, 6);
  assert.equal(sides.filter((s) => s === 'eic').length, 4);
});

test('every size and combination: right sides, no doubles, chosen characters always in', () => {
  let fits = 0;
  for (let n = 5; n <= 10; n++) {
    for (const options of combinations) {
      if (overfullSide(n, options)) {
        assert.throws(() => g.createGame(ids(n), options), { code: 'TOO_MANY_POWERS' });
        continue;
      }
      fits++;
      for (let i = 0; i < 20; i++) {
        const cards = [...g.createGame(ids(n), options).characters.values()];
        assert.equal(new Set(cards).size, n, 'nobody shares a character');
        assert.equal(cards.filter((c) => CHARACTERS[c] === 'nawab').length, FACTIONS[n].nawab);
        assert.equal(cards.filter((c) => CHARACTERS[c] === 'eic').length, FACTIONS[n].eic);
        for (const c of ['mirMadan', 'mirJafar', ...OPTIONAL_POWERS.filter((p) => options[p])]) {
          assert.ok(cards.includes(c), `${c} with ${n} players`);
        }
        // Mohan Lal, switched off, is only dealt when the plain characters run out.
        if (!options.mohanLal && n <= 8) assert.equal(cards.includes('mohanLal'), false);
      }
    }
  }
  assert.equal(fits, 2 * 8 + 3 * 14 + 16, 'one, two or three Company seats beside Mir Jafar');
});

test('cards are dealt at random: anyone can be Mir Madan', () => {
  const seats = Array(5).fill(0);
  for (let i = 0; i < 3000; i++) {
    const [id] = [...g.createGame(ids(5)).characters].find(([, c]) => c === 'mirMadan');
    seats[ids(5).indexOf(id)]++;
  }
  for (const hits of seats) assert.ok(hits > 480 && hits < 720, `expected about 600, got ${hits}`);
});

test('every size and combination: each player learns exactly what the rulebook allows', () => {
  for (let n = 5; n <= 10; n++) {
    for (const options of combinations) {
      if (overfullSide(n, options)) continue;
      for (let i = 0; i < 10; i++) {
        const game = g.createGame(ids(n), options);
        for (const me of game.order) {
          const expected = new Map(expectedKnowledge(game.characters, options, me));
          const got = knowledgeOf(game, me);
          assert.deepEqual(new Map(got.map((k) => [k.id, k.as])), expected);
          assert.equal(got.length, expected.size);
          const seats = got.map((k) => game.order.indexOf(k.id));
          assert.deepEqual(seats, [...seats].sort((a, b) => a - b), 'listed in seat order');
        }
      }
    }
  }
});

test('the server holds back what a player knows until they reach that step', () => {
  const options = { mohanLal: true, raiDurlabh: true, umichand: true, ghosetiBegum: false, spy: false };
  const game = g.createGame(ids(7), options);
  const room = {
    code: 'TEST', hostId: 'p0', options, game,
    players: new Map(ids(7).map((id) => [id, { id, name: id, sockets: new Set() }])),
  };
  const [madan] = [...game.characters].find(([, c]) => c === 'mirMadan');
  const known = () => viewFor(room, madan).game.my.known;
  assert.equal(known(), null);
  g.nextRevealStage(game, madan, 0);
  assert.equal(known(), null);
  g.nextRevealStage(game, madan, 0); // a double tap does not skip a step
  assert.equal(known(), null);
  g.nextRevealStage(game, madan, 1);
  assert.equal(known().length, 2, 'two of three: Rai Durlabh stays hidden');
  assert.equal(game.phase, 'reveal');
  g.forceReady(game);
  assert.equal(game.phase, 'propose');
});
