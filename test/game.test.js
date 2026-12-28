import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../server/game.js';
import { cleanName, nameKey } from '../server/names.js';
import { shuffle } from '../server/deal.js';
import { RoomStore } from '../server/rooms.js';
import { TEAM_SIZES, betrayalsNeeded } from '../server/rules.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const withRole = (game, role) => game.order.filter((id) => game.characters.get(id) === role);
const side = (game, f) => game.order.filter((id) => g.factionOf(game, id) === f);

function start(n) {
  const game = g.createGame(ids(n));
  g.forceReady(game);
  return game;
}
function vote(game, yes) {
  const turn = g.turnKey(game);
  game.order.forEach((id, i) => g.castVote(game, id, i < yes, turn));
}
/** Plays one approved chapter with the given number of betrayals. */
function chapter(game, betrayals) {
  const size = g.teamSize(game);
  const eic = side(game, 'eic').slice(0, betrayals);
  const team = [...eic, ...side(game, 'nawab'), ...side(game, 'eic').slice(betrayals)].slice(0, size);
  g.proposeTeam(game, g.senapatiId(game), team);
  vote(game, game.order.length);
  g.advance(game);
  const turn = g.turnKey(game);
  team.forEach((id) => g.playCard(game, id, eic.includes(id) ? 'betrayal' : 'success', turn));
  const { winner } = g.pileOutcome(game);
  g.advance(game);
  return winner;
}

test('factions match the table and always hold Mir Madan and Mir Jafar', () => {
  const expected = { 5: [3, 2], 6: [4, 2], 7: [4, 3], 8: [5, 3], 9: [6, 3], 10: [6, 4] };
  for (const [n, [nawab, eic]] of Object.entries(expected)) {
    const game = g.createGame(ids(Number(n)));
    assert.equal(side(game, 'nawab').length, nawab);
    assert.equal(side(game, 'eic').length, eic);
    assert.equal(withRole(game, 'mirMadan').length, 1);
    assert.equal(withRole(game, 'mirJafar').length, 1);
  }
  assert.throws(() => g.createGame(ids(4)));
  assert.throws(() => g.createGame(ids(11)));
});

test('team sizes and two-betrayal chapters match the table', () => {
  assert.deepEqual(TEAM_SIZES, {
    5: [2, 3, 2, 3, 3],
    6: [2, 3, 4, 3, 4],
    7: [2, 3, 3, 4, 4],
    8: [3, 4, 4, 5, 5],
    9: [3, 4, 4, 5, 5],
    10: [3, 4, 4, 5, 5],
  });
  for (let n = 5; n <= 10; n++) {
    for (let c = 1; c <= 5; c++) assert.equal(betrayalsNeeded(n, c), c === 4 && n >= 7 ? 2 : 1);
  }
});

test('a tie rejects the team and moves the token on', () => {
  const game = start(6);
  const first = game.senapatiIndex;
  g.proposeTeam(game, g.senapatiId(game), game.order.slice(0, 2));
  vote(game, 3);
  assert.equal(game.proposals[0].approved, false);
  assert.equal(game.failedProposals, 1);
  g.advance(game);
  assert.equal(game.phase, 'propose');
  assert.equal(game.senapatiIndex, (first + 1) % 6);
  g.proposeTeam(game, g.senapatiId(game), game.order.slice(0, 2));
  vote(game, 4);
  g.advance(game);
  assert.equal(game.phase, 'mission');
});

test('five rejections in one chapter give the EIC the game', () => {
  const game = start(5);
  for (let i = 0; i < 5; i++) {
    assert.equal(game.phase, 'propose');
    g.proposeTeam(game, g.senapatiId(game), game.order.slice(0, 2));
    vote(game, 2);
    g.advance(game);
  }
  assert.deepEqual(game.result, { winner: 'eic', reason: 'proposals' });
});

test('rejections reset after a chapter is played, and the token passes', () => {
  const game = start(5);
  g.proposeTeam(game, g.senapatiId(game), game.order.slice(0, 2));
  vote(game, 0);
  g.advance(game);
  const before = game.senapatiIndex;
  chapter(game, 0);
  assert.equal(game.failedProposals, 0);
  assert.equal(game.chapter, 2);
  assert.equal(game.senapatiIndex, (before + 1) % 5);
});

test('chapter 4 needs two betrayals from seven players up', () => {
  for (const [n, one] of [[5, 'eic'], [6, 'eic'], [7, 'nawab'], [10, 'nawab']]) {
    for (const [betrayals, winner] of [[1, one], [2, 'eic']]) {
      const game = start(n);
      for (const b of [0, 1, 0]) chapter(game, b);
      assert.equal(game.chapter, 4);
      assert.equal(chapter(game, betrayals), winner, `${n} players, ${betrayals} betrayals`);
    }
  }
});

test('three EIC chapters end the game; three Nawab chapters call Mir Jafar', () => {
  const lost = start(7);
  for (let i = 0; i < 3; i++) chapter(lost, 1);
  assert.deepEqual(lost.result, { winner: 'eic', reason: 'chapters' });

  for (const found of [true, false]) {
    const game = start(7);
    for (let i = 0; i < 3; i++) chapter(game, 0);
    assert.equal(game.phase, 'assassinate');
    const [jafar] = withRole(game, 'mirJafar');
    const [madan] = withRole(game, 'mirMadan');
    const conspirator = side(game, 'eic').find((id) => id !== jafar);
    const loyalist = side(game, 'nawab').find((id) => id !== madan);
    assert.throws(() => g.accuse(game, conspirator, madan), { code: 'NOT_MIR_JAFAR' });
    assert.throws(() => g.accuse(game, jafar, conspirator), { code: 'BAD_TARGET' });
    g.accuse(game, jafar, found ? madan : loyalist);
    assert.equal(game.result.winner, found ? 'eic' : 'nawab');
  }
});

test('illegal moves are refused', () => {
  const game = start(5);
  const boss = g.senapatiId(game);
  const other = game.order.find((id) => id !== boss);
  const [a, b, c] = game.order;
  assert.throws(() => g.proposeTeam(game, other, [a, b]), { code: 'NOT_SENAPATI' });
  for (const bad of [[a], [a, a], [a, b, c], [a, 'nobody'], 'ab', null]) {
    assert.throws(() => g.proposeTeam(game, boss, bad), { code: 'BAD_TEAM' });
  }
  const loyal = side(game, 'nawab')[0];
  const spy = side(game, 'eic')[0];
  g.proposeTeam(game, boss, [loyal, spy]);
  assert.throws(() => g.castVote(game, a, true, '9.9'), { code: 'STALE' });
  g.castVote(game, a, true, '1.1');
  assert.throws(() => g.castVote(game, a, false, '1.1'), { code: 'ALREADY_VOTED' });
  game.order.slice(1).forEach((id) => g.castVote(game, id, true, '1.1'));
  g.advance(game);
  assert.throws(() => g.playCard(game, loyal, 'betrayal', '1.1'), { code: 'LOYAL' });
  const outsider = game.order.find((id) => ![loyal, spy].includes(id));
  assert.throws(() => g.playCard(game, outsider, 'success', '1.1'), { code: 'NOT_ON_TEAM' });
  g.playCard(game, spy, 'betrayal', '1.1');
  assert.throws(() => g.playCard(game, spy, 'success', '1.1'), { code: 'ALREADY_PLAYED' });
  g.playCard(game, loyal, 'success', '1.1');
  assert.equal(game.cards.size, 0, 'who played what is forgotten');
});

test('the pile is shuffled: play order does not decide card order', () => {
  let first = 0;
  for (let i = 0; i < 2000; i++) if (shuffle(['b', 's', 's'])[0] === 'b') first++;
  assert.ok(first > 550 && first < 790, `expected about 667, got ${first}`);
});

test('names: Bengali and English work, lookalikes collide, junk is refused', () => {
  assert.equal(cleanName('  মীর   মদন '), 'মীর মদন');
  assert.equal(cleanName('ক্ষুদিরাম'), 'ক্ষুদিরাম');
  assert.equal(cleanName('ab\u202Ecd'), 'abcd');
  assert.equal(nameKey('Rahim'), nameKey('ＲＡＨＩＭ'));
  assert.equal(nameKey('র\u200d্যাব'), nameKey('র্যাব'));
  for (const bad of ['', '   ', '!!!', '\u200d', 'x'.repeat(17), null, 5]) {
    assert.throws(() => cleanName(bad), { code: 'BAD_NAME' });
  }
});

test('rooms: duplicate names, full rooms, host handover and expiry', () => {
  const store = new RoomStore({ roomTtlMs: 1000, hostGraceMs: 100 });
  const { room, player: host } = store.create('Asif');
  assert.match(room.code, /^[A-Z]{4}$/);
  assert.throws(() => store.join(room.code, 'ASIF'), { code: 'NAME_TAKEN' });
  const { player: second, token } = store.join(room.code.toLowerCase(), 'রহিম');
  assert.equal(store.resume(room.code, token).player, second);
  assert.throws(() => store.resume(room.code, 'wrong'), { code: 'NO_SEAT' });

  second.sockets.add({});
  const now = Date.now();
  assert.equal(store.sweep(now + 50).changed.length, 0, 'within the grace period');
  assert.equal(store.sweep(now + 500).changed.length, 1);
  assert.equal(room.hostId, second.id);
  assert.notEqual(host.id, second.id);

  for (let i = 0; i < 8; i++) store.join(room.code, `P${i}`);
  assert.throws(() => store.join(room.code, 'Extra'), { code: 'FULL_ROOM' });
  assert.equal(store.sweep(now + 5000).closed.length, 1);
  assert.throws(() => store.get(room.code), { code: 'NO_ROOM' });
});
