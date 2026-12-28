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

export const ROLE_FACTION = {
  mirMadan: 'nawab',
  loyalist: 'nawab',
  mirJafar: 'eic',
  conspirator: 'eic',
};

/** The unshuffled list of roles for a table of this size. */
export function rolesFor(playerCount) {
  const { nawab, eic } = FACTIONS[playerCount];
  return [
    'mirMadan',
    ...Array(nawab - 1).fill('loyalist'),
    'mirJafar',
    ...Array(eic - 1).fill('conspirator'),
  ];
}

/** Time given to turning over one card when a chapter is revealed. */
export const FLIP_MS = 1300;
