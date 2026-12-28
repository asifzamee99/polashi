export const ROLES = {
  mirMadan: {
    bn: 'মীর মদন',
    en: 'Mir Madan',
    side: "Mir Madan, on the Nawab's side",
    about: "You know who works for the Company. Steer the Nawab's side without giving yourself away: if Mir Jafar works out who you are, the Company wins.",
    list: "The Company's people",
    note: 'One of them is Mir Jafar. You are not told which.',
  },
  loyalist: {
    bn: 'নবাবের অনুগত',
    en: 'Nawab Loyalist',
    side: 'Nawab Loyalist',
    about: 'You know only yourself. Watch who proposes whom, who votes for what, and which teams fail.',
  },
  mirJafar: {
    bn: 'মীর জাফর',
    en: 'Mir Jafar',
    side: 'Mir Jafar, with the East India Company',
    about: 'Wreck three chapters without being noticed. If the Nawab wins three first, you get one guess at who Mir Madan is.',
    list: 'Your fellow conspirators',
  },
  conspirator: {
    bn: 'কোম্পানির ষড়যন্ত্রী',
    en: 'EIC Conspirator',
    side: 'East India Company Conspirator',
    about: 'Get onto teams and betray them at the right moment. Listen for whoever knows too much: that is Mir Madan.',
    list: 'Your fellow conspirators',
  },
};

export const SIDES = {
  nawab: { bn: 'নবাব', en: 'Nawab' },
  eic: { bn: 'কোম্পানি', en: 'East India Company' },
};

/** Why the game ended. `accused` is the player Mir Jafar named, if it came to that. */
export const REASONS = {
  proposals: () => 'Five teams in a row were rejected in one chapter.',
  chapters: () => 'The Company won three chapters.',
  found: (accused) => `Mir Jafar named ${accused}, who really was Mir Madan.`,
  survived: (accused) => `Mir Jafar named ${accused}, who was not Mir Madan.`,
};

export const bn = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
