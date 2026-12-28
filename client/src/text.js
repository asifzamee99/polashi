/** The ten characters. `power` is the line shown in the lobby for the ones the host can switch on. */
export const CHARACTERS = {
  mirMadan: { bn: 'মীর মদন', en: 'Mir Madan', side: 'nawab' },
  mohanLal: {
    bn: 'মোহন লাল',
    en: 'Mohan Lal',
    side: 'nawab',
    power: 'Knows who Mir Madan is, and can protect him.',
  },
  siraj: { bn: 'নবাব সিরাজ-উদ-দৌলা', en: 'Nawab Siraj-ud-Daulah', side: 'nawab' },
  lutfunnisa: { bn: 'লুৎফুন্নিসা বেগম', en: 'Lutfunnisa Begum', side: 'nawab' },
  deBussy: { bn: 'ডেবুসি', en: 'de Bussy', side: 'nawab' },
  saintFrais: { bn: 'সেন্ট ফ্রে', en: 'Saint Frais', side: 'nawab' },
  mirJafar: { bn: 'মীর জাফর', en: 'Mir Jafar', side: 'eic' },
  raiDurlabh: {
    bn: 'রায় দুর্লভ',
    en: 'Rai Durlabh',
    side: 'eic',
    power: 'Mir Madan is not told that he is with the Company.',
  },
  umichand: {
    bn: 'উমিচাঁদ',
    en: 'Umichand',
    side: 'eic',
    power: 'The Company knows him, but he does not know the Company.',
  },
  ghosetiBegum: {
    bn: 'ঘষেটি বেগম',
    en: 'Ghoseti Begum',
    side: 'eic',
    power: 'Looks like Mir Madan to Mohan Lal.',
  },
};

export const POWERS = ['mohanLal', 'raiDurlabh', 'umichand', 'ghosetiBegum'];

export const SIDES = {
  nawab: { bn: 'নবাব', en: 'Nawab', on: "On the Nawab's side" },
  eic: { bn: 'কোম্পানি', en: 'East India Company', on: 'With the East India Company' },
};

/** What a player should try to do, given their card and the powers in this game. */
export function adviceFor({ character, faction, power }, options) {
  if (character === 'mirMadan') {
    return "Steer the Nawab's side without giving yourself away. If Mir Jafar works out who you are, the Company wins.";
  }
  if (character === 'mirJafar') {
    return 'Wreck three chapters without being noticed. If the Nawab wins three first, you get one guess at who Mir Madan is.';
  }
  if (power && character === 'mohanLal') {
    return 'Back Mir Madan without making it obvious. Mir Jafar would love to know who you trust.';
  }
  if (power && character === 'raiDurlabh') {
    return 'Mir Madan does not know you are with the Company. Get onto teams while you are trusted.';
  }
  if (power && character === 'umichand') {
    return 'You are on your own. Betray chapters, and work out who else is doing it.';
  }
  if (power && character === 'ghosetiBegum') {
    return options.mohanLal
      ? 'To Mohan Lal you look exactly like Mir Madan. Act the part.'
      : "Your power works on Mohan Lal, and his is off in this game. Play as one of the Company's people.";
  }
  return faction === 'eic'
    ? 'Get onto teams and betray them at the right moment. Listen for whoever knows too much: that is Mir Madan.'
    : 'You know only yourself. Watch who proposes whom, who votes for what, and which teams fail.';
}

/** The night, step by step, as everyone at the table would hear it read out. */
export function nightSteps(options) {
  const steps = [
    options.umichand
      ? "The Company's people see each other. Umichand does not look."
      : "The Company's people see each other.",
  ];
  if (options.umichand) steps.push('Umichand shows himself to the Company. He is not told who they are.');
  steps.push(
    options.raiDurlabh
      ? "Mir Madan sees the Company's people, all except Rai Durlabh."
      : "Mir Madan sees the Company's people.",
  );
  if (options.mohanLal) {
    steps.push(
      options.ghosetiBegum
        ? 'Mohan Lal sees Mir Madan and Ghoseti Begum, but not which is which.'
        : 'Mohan Lal sees Mir Madan.',
    );
  }
  return steps;
}

/** Why the game ended. `accused` is the player Mir Jafar named, if it came to that. */
export const REASONS = {
  proposals: () => 'Five teams in a row were rejected in one chapter.',
  chapters: () => 'The Company won three chapters.',
  found: (accused) => `Mir Jafar named ${accused}, who really was Mir Madan.`,
  survived: (accused) => `Mir Jafar named ${accused}, who was not Mir Madan.`,
};

export const bn = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
