// Builds what one player is allowed to see. This is the only place where game
// state is turned into something that leaves the server, so secrecy lives here.

import { READY, checkedChapter, factionOf, pileOutcome, senapatiId, teamSize, turnKey } from './game.js';
import { knowledgeOf } from './reveal.js';
import {
  FACTIONS,
  FLIP_MS,
  MAX_FAILED_PROPOSALS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  OPTIONAL_POWERS,
  SPY_PLAYERS,
  TEAM_SIZES,
  betrayalsNeeded,
  overfullSide,
  roomForPowers,
} from './rules.js';

export function viewFor(room, meId) {
  const { game } = room;
  const count = room.players.size;
  return {
    code: room.code,
    phase: game ? game.phase : 'lobby',
    hostId: room.hostId,
    me: meId,
    split: FACTIONS[count] ?? null,
    options: room.options,
    // For the lobby: how many optional characters fit, and whether too many are on.
    fit: FACTIONS[count]
      ? { room: roomForPowers(count), overfull: overfullSide(count, room.options) }
      : null,
    spyPlayers: SPY_PLAYERS,
    limits: { min: MIN_PLAYERS, max: MAX_PLAYERS },
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      online: p.sockets.size > 0,
    })),
    game: game ? gameView(game, meId) : null,
  };
}

function gameView(game, meId) {
  const count = game.order.length;
  const { phase } = game;
  const view = {
    order: game.order,
    options: game.options,
    factions: FACTIONS[count],
    chapter: game.chapter,
    attempt: game.attempt,
    turn: turnKey(game),
    teamSize: teamSize(game),
    track: TEAM_SIZES[count].map((size, i) => ({
      size,
      betrayalsNeeded: betrayalsNeeded(count, i + 1),
      winner: game.chapters[i]?.winner ?? null,
    })),
    failedProposals: game.failedProposals,
    maxFailed: MAX_FAILED_PROPOSALS,
    senapatiId: senapatiId(game),
    team: game.team,
    proposals: game.proposals,
    chapters: game.chapters,
    my: privateKnowledge(game, meId),
  };

  // How many people the table waits for, not who. The Nawab's side has nothing to decide on a
  // chapter, and some characters have more to read, so a slow player would give something away.
  if (phase === 'reveal') view.waiting = game.order.filter((id) => game.stages.get(id) !== READY).length;
  // Votes are for everyone to compare, so who has voted is public. How they voted waits for the last one.
  if (phase === 'vote') {
    view.done = [...game.votes.keys()];
    view.myVote = game.votes.get(meId) ?? null;
  }
  if (phase === 'mission') {
    view.waiting = game.team.length - game.cards.size;
    view.my.played = game.cards.has(meId);
  }
  if (phase === 'missionResult') {
    view.reveal = {
      pile: game.pile,
      ...pileOutcome(game),
      flipMs: FLIP_MS,
      elapsedMs: Date.now() - game.phaseStartedAt,
    };
  }
  if (game.spy) {
    // Who checked whom happens in the open. What came back is told to that Spy alone.
    view.spy = {
      holder: game.spy.holder,
      spies: game.spy.spies,
      target: game.spy.target,
      afterChapter: phase.startsWith('spy') ? checkedChapter(game) : null,
      checks: game.spy.checks.map(({ chapter, spyId, targetId }) => ({ chapter, spyId, targetId })),
    };
  }
  if (phase === 'over') {
    view.over = {
      ...game.result,
      accusedId: game.accusedId,
      characters: Object.fromEntries(game.characters),
    };
  }
  return view;
}

/** A player's own card, and only once they have reached that step, what it lets them know. */
function privateKnowledge(game, meId) {
  const character = game.characters.get(meId);
  const stage = game.phase === 'reveal' ? game.stages.get(meId) : READY;
  const my = {
    stage,
    character,
    faction: factionOf(game, meId),
    // False when the card shows a power that the host left switched off.
    power: !OPTIONAL_POWERS.includes(character) || game.options[character],
    known: stage >= 2 ? knowledgeOf(game, meId) : null,
  };
  if (game.spy) {
    my.checks = game.spy.checks
      .filter((c) => c.spyId === meId)
      .map(({ chapter, targetId, faction }) => ({ chapter, targetId, faction }));
  }
  return my;
}
