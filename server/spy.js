// The Spy variant (গুপ্তচর). The Spy holds the two loyalty cards. After chapters 2, 3
// and 4 the Spy hands them to another player, who secretly gives back the one that
// matches their side, keeps the pair, and is the next Spy.

import { GameError } from './errors.js';
import { CHARACTERS, MAX_SPIES, SPY_CHAPTERS } from './rules.js';

export function createSpy(order, senapatiIndex) {
  // Play passes to the left, so the player on the right is the one before.
  const first = order[(senapatiIndex - 1 + order.length) % order.length];
  return {
    holder: first, // the current Spy, or null once the last check is done
    spies: [first], // everyone who has been the Spy; none of them can be checked
    target: null, // who is being checked right now
    checks: [], // { chapter, spyId, targetId, faction }: the faction is for the Spy only
  };
}

/** Whether a check follows this chapter. */
export const isDue = (game, chapter) =>
  Boolean(game.spy?.holder) && SPY_CHAPTERS.includes(chapter);

export function chooseTarget(game, meId, targetId) {
  const { spy } = game;
  if (meId !== spy.holder) throw new GameError('NOT_SPY', 'Only the Spy can do that.');
  if (!game.characters.has(targetId)) throw new GameError('BAD_TARGET', 'Choose a player.');
  if (spy.spies.includes(targetId)) {
    throw new GameError('WAS_SPY', 'Someone who has been the Spy cannot be checked.');
  }
  spy.target = targetId;
}

export function returnCard(game, meId, card, chapter) {
  const { spy } = game;
  if (meId !== spy.target) throw new GameError('NOT_TARGET', 'The Spy did not choose you.');
  const faction = CHARACTERS[game.characters.get(meId)];
  if (card !== faction) {
    throw new GameError('WRONG_LOYALTY', 'You must give back the card that matches your side.');
  }
  spy.checks.push({ chapter, spyId: spy.holder, targetId: meId, faction });
}

/** The Spy has looked. The pair of cards, and the job, pass to the player who was checked. */
export function passOn(game) {
  const { spy } = game;
  if (spy.spies.length < MAX_SPIES) {
    spy.holder = spy.target;
    spy.spies.push(spy.target);
  } else {
    spy.holder = null;
  }
  spy.target = null;
}
