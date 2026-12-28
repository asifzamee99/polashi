// Builds what one player is allowed to see. This is the only place where game
// state is turned into something that leaves the server, so secrecy lives here.

import { factionOf, pileOutcome, senapatiId, teamSize, turnKey } from './game.js';
import {
  FACTIONS,
  FLIP_MS,
  MAX_FAILED_PROPOSALS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  TEAM_SIZES,
  betrayalsNeeded,
} from './rules.js';

export function viewFor(room, meId) {
  const { game } = room;
  return {
    code: room.code,
    phase: game ? game.phase : 'lobby',
    hostId: room.hostId,
    me: meId,
    split: FACTIONS[room.players.size] ?? null,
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

  if (phase === 'reveal') view.done = [...game.ready];
  // Who has voted or played is public. What they chose is not.
  if (phase === 'vote') {
    view.done = [...game.votes.keys()];
    view.myVote = game.votes.get(meId) ?? null;
  }
  if (phase === 'mission') view.done = [...game.cards.keys()];
  if (phase === 'missionResult') {
    view.reveal = {
      pile: game.pile,
      ...pileOutcome(game),
      flipMs: FLIP_MS,
      elapsedMs: Date.now() - game.phaseStartedAt,
    };
  }
  if (phase === 'over') {
    view.over = {
      ...game.result,
      accusedId: game.accusedId,
      roles: Object.fromEntries(game.roles),
    };
  }
  return view;
}

/** A player's own role, plus the people that role is allowed to recognise. */
function privateKnowledge(game, meId) {
  const role = game.roles.get(meId);
  const faction = factionOf(game, meId);
  const seesEic = role === 'mirMadan' || faction === 'eic';
  return {
    role,
    faction,
    // Ids only. Mir Madan is not told which of them is Mir Jafar, and nor is the EIC.
    eic: seesEic ? game.order.filter((id) => id !== meId && factionOf(game, id) === 'eic') : null,
  };
}
