// The fixed numbers of the game. Everything else reads them from here.

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const CHAPTERS = 5;
export const WINS_NEEDED = 3;
export const MAX_FAILED_PROPOSALS = 5;

export const FACTIONS = {
  5: { nawab: 3, eic: 2 },
  6: { nawab: 4, eic: 2 },
  7: { nawab: 4, eic: 3 },
  8: { nawab: 5, eic: 3 },
  9: { nawab: 6, eic: 3 },
  10: { nawab: 6, eic: 4 },
};

// Team size for chapters 1 to 5.
export const TEAM_SIZES = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

/** Betrayal cards the EIC needs to win a chapter (chapter is 1 to 5). */
export function betrayalsNeeded(playerCount, chapter) {
  return chapter === 4 && playerCount >= 7 ? 2 : 1;
}

/** The ten character cards, and the side each one is on. */
export const CHARACTERS = {
  mirMadan: 'nawab',
  mohanLal: 'nawab',
  siraj: 'nawab',
  lutfunnisa: 'nawab',
  deBussy: 'nawab',
  saintFrais: 'nawab',
  mirJafar: 'eic',
  raiDurlabh: 'eic',
  umichand: 'eic',
  ghosetiBegum: 'eic',
};

/** Characters whose power the host can switch on. Mir Madan and Mir Jafar always have theirs. */
export const OPTIONAL_POWERS = ['mohanLal', 'raiDurlabh', 'umichand', 'ghosetiBegum'];

export const defaultOptions = () => ({
  mohanLal: false,
  raiDurlabh: false,
  umichand: false,
  ghosetiBegum: false,
  spy: false,
});

/** The Spy variant: checks happen after these chapters, and it suits tables of this size. */
export const SPY_CHAPTERS = [2, 3, 4];
export const MAX_SPIES = 3;
export const SPY_PLAYERS = 7;

/** How many optional characters each side has room for beside Mir Madan and Mir Jafar. */
export function roomForPowers(playerCount) {
  const { nawab, eic } = FACTIONS[playerCount];
  return { nawab: nawab - 1, eic: eic - 1 };
}

/** The side that has more characters switched on than seats, or null if everyone fits. */
export function overfullSide(playerCount, options) {
  const room = roomForPowers(playerCount);
  const on = (side) => OPTIONAL_POWERS.filter((c) => options[c] && CHARACTERS[c] === side).length;
  return ['nawab', 'eic'].find((side) => on(side) > room[side]) ?? null;
}

/** Time given to turning over one card when a chapter is revealed. */
export const FLIP_MS = 1300;
