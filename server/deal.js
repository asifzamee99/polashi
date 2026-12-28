// Decides which character cards are in the game and who gets which.

import { randomInt } from 'node:crypto';
import { CHARACTERS, FACTIONS, OPTIONAL_POWERS } from './rules.js';

/** Fisher–Yates with a cryptographic random source. Returns a new array. */
export function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The cards for a table of this size, unshuffled. Mir Madan, Mir Jafar and every
 * character the host switched on are always in. The other seats go to characters
 * without a power, picked at random. If those run out, a switched-off character
 * fills the seat and is played without its power.
 */
export function cardsFor(playerCount, options) {
  const pick = (side, leader) => {
    const names = Object.keys(CHARACTERS).filter((c) => CHARACTERS[c] === side && c !== leader);
    const on = names.filter((c) => options[c]);
    const plain = shuffle(names.filter((c) => !OPTIONAL_POWERS.includes(c)));
    const off = shuffle(names.filter((c) => OPTIONAL_POWERS.includes(c) && !options[c]));
    return [leader, ...on, ...plain, ...off].slice(0, FACTIONS[playerCount][side]);
  };
  return [...pick('nawab', 'mirMadan'), ...pick('eic', 'mirJafar')];
}

export function deal(playerIds, options) {
  const cards = shuffle(cardsFor(playerIds.length, options));
  return new Map(playerIds.map((id, i) => [id, cards[i]]));
}
