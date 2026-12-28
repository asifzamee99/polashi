// The game state machine. Pure logic: no sockets, no timers, no rooms.
// Phases: reveal, propose, vote, voteResult, mission, missionResult, assassinate, over.

import { randomInt } from 'node:crypto';
import {
  FACTIONS,
  MAX_FAILED_PROPOSALS,
  ROLE_FACTION,
  TEAM_SIZES,
  WINS_NEEDED,
  betrayalsNeeded,
  rolesFor,
} from './rules.js';

export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Fisher–Yates with a cryptographic random source. Returns a new array. */
export function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createGame(playerIds) {
  const count = playerIds.length;
  if (!FACTIONS[count]) throw new GameError('PLAYER_COUNT', 'Polashi needs 5 to 10 players.');
  const roles = shuffle(rolesFor(count));
  const game = {
    order: [...playerIds], // turn order; the Senapati token moves along it
    roles: new Map(playerIds.map((id, i) => [id, roles[i]])),
    phase: 'reveal',
    phaseStartedAt: Date.now(),
    ready: new Set(),
    senapatiIndex: randomInt(count),
    chapter: 1,
    attempt: 1,
    failedProposals: 0,
    team: [],
    votes: new Map(),
    cards: new Map(), // who played what; wiped the moment the pile is shuffled
    pile: null, // shuffled cards of the chapter being revealed
    chapters: [], // finished chapters
    proposals: [], // every resolved proposal
    accusedId: null,
    result: null, // { winner, reason }
  };
  return game;
}

export const factionOf = (game, id) => ROLE_FACTION[game.roles.get(id)];
export const senapatiId = (game) => game.order[game.senapatiIndex];
export const teamSize = (game) => TEAM_SIZES[game.order.length][game.chapter - 1];

/** Names one round of voting, so that a late tap can't count in the next one. */
export const turnKey = (game) => `${game.chapter}.${game.attempt}`;

function setPhase(game, phase) {
  game.phase = phase;
  game.phaseStartedAt = Date.now();
}

function need(game, phase) {
  if (game.phase !== phase) throw new GameError('WRONG_PHASE', 'The game has already moved on.');
}

function needPlayer(game, id) {
  if (!game.roles.has(id)) throw new GameError('NOT_PLAYING', 'You are not in this game.');
}

function needTurn(game, turn) {
  if (turn !== turnKey(game)) throw new GameError('STALE', 'That was for an earlier round.');
}

function passToken(game) {
  game.senapatiIndex = (game.senapatiIndex + 1) % game.order.length;
}

function finish(game, winner, reason) {
  game.result = { winner, reason };
  setPhase(game, 'over');
}

// ---------------------------------------------------------------- role reveal

export function markReady(game, id) {
  need(game, 'reveal');
  needPlayer(game, id);
  game.ready.add(id);
  if (game.ready.size === game.order.length) setPhase(game, 'propose');
}

export function forceReady(game) {
  need(game, 'reveal');
  setPhase(game, 'propose');
}

// ------------------------------------------------------------- team formation

export function proposeTeam(game, id, team) {
  need(game, 'propose');
  if (id !== senapatiId(game)) {
    throw new GameError('NOT_SENAPATI', 'Only the Senapati can choose the team.');
  }
  const size = teamSize(game);
  const valid =
    Array.isArray(team) &&
    team.length === size &&
    new Set(team).size === size &&
    team.every((p) => typeof p === 'string' && game.roles.has(p));
  if (!valid) throw new GameError('BAD_TEAM', `Choose exactly ${size} players.`);
  // Keep the team in turn order, so the order of selection says nothing.
  game.team = game.order.filter((p) => team.includes(p));
  game.votes = new Map();
  setPhase(game, 'vote');
}

/** Moves the token on without counting a rejection. For an absent Senapati. */
export function skipSenapati(game) {
  need(game, 'propose');
  passToken(game);
  setPhase(game, 'propose');
}

export function castVote(game, id, approve, turn) {
  need(game, 'vote');
  needPlayer(game, id);
  needTurn(game, turn);
  if (typeof approve !== 'boolean') throw new GameError('BAD_VOTE', 'Vote yes or no.');
  if (game.votes.has(id)) throw new GameError('ALREADY_VOTED', 'Your vote is already in.');
  game.votes.set(id, approve);
  if (game.votes.size < game.order.length) return;

  const yes = [...game.votes.values()].filter(Boolean).length;
  const approved = yes > game.order.length - yes;
  if (!approved) game.failedProposals += 1;
  game.proposals.push({
    chapter: game.chapter,
    attempt: game.attempt,
    senapatiId: senapatiId(game),
    team: [...game.team],
    votes: Object.fromEntries(game.order.map((p) => [p, game.votes.get(p)])),
    yes,
    no: game.order.length - yes,
    approved,
  });
  setPhase(game, 'voteResult');
}

// ---------------------------------------------------------- chapter execution

export function playCard(game, id, card, turn) {
  need(game, 'mission');
  needPlayer(game, id);
  needTurn(game, turn);
  if (!game.team.includes(id)) throw new GameError('NOT_ON_TEAM', 'You are not on this team.');
  if (card !== 'success' && card !== 'betrayal') throw new GameError('BAD_CARD', 'Unknown card.');
  if (card === 'betrayal' && factionOf(game, id) !== 'eic') {
    throw new GameError('LOYAL', "The Nawab's side cannot play Betrayal.");
  }
  if (game.cards.has(id)) throw new GameError('ALREADY_PLAYED', 'Your card is already in.');
  game.cards.set(id, card);
  if (game.cards.size < game.team.length) return;

  game.pile = shuffle(game.cards.values());
  game.cards = new Map(); // from here on nobody, server included, knows who played what
  setPhase(game, 'missionResult');
}

export function pileOutcome(game) {
  const betrayals = game.pile.filter((c) => c === 'betrayal').length;
  const winner = betrayals >= betrayalsNeeded(game.order.length, game.chapter) ? 'eic' : 'nawab';
  return { betrayals, successes: game.pile.length - betrayals, winner };
}

// ------------------------------------------------- leaving the result screens

/** Moves on from voteResult or missionResult. */
export function advance(game) {
  if (game.phase === 'voteResult') {
    if (game.proposals.at(-1).approved) {
      game.cards = new Map();
      setPhase(game, 'mission');
    } else if (game.failedProposals >= MAX_FAILED_PROPOSALS) {
      finish(game, 'eic', 'proposals');
    } else {
      game.attempt += 1;
      game.team = [];
      passToken(game);
      setPhase(game, 'propose');
    }
    return;
  }

  need(game, 'missionResult');
  game.chapters.push({
    chapter: game.chapter,
    team: [...game.team],
    pile: game.pile,
    ...pileOutcome(game),
  });
  game.pile = null;
  game.team = [];
  game.failedProposals = 0;
  const wins = (side) => game.chapters.filter((c) => c.winner === side).length;
  if (wins('eic') >= WINS_NEEDED) return finish(game, 'eic', 'chapters');
  if (wins('nawab') >= WINS_NEEDED) return setPhase(game, 'assassinate');
  game.chapter += 1;
  game.attempt = 1;
  passToken(game);
  setPhase(game, 'propose');
}

// ----------------------------------------------------------- Mir Madan check

export function accuse(game, id, targetId) {
  need(game, 'assassinate');
  if (game.roles.get(id) !== 'mirJafar') {
    throw new GameError('NOT_MIR_JAFAR', 'Only Mir Jafar can name Mir Madan.');
  }
  if (!game.roles.has(targetId) || factionOf(game, targetId) === 'eic') {
    throw new GameError('BAD_TARGET', "Choose someone from the Nawab's side.");
  }
  game.accusedId = targetId;
  if (game.roles.get(targetId) === 'mirMadan') finish(game, 'eic', 'found');
  else finish(game, 'nawab', 'survived');
}
