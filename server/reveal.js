// The night: who opens their eyes, and whom they see. It follows the rulebook's
// script step by step, so each player's knowledge is the sum of the steps they took part in.

import { CHARACTERS } from './rules.js';

/**
 * Returns what one player learns: a list of { id, as }.
 *   as 'eic'        this player is with the Company
 *   as 'umichand'   with the Company, and is Umichand
 *   as 'mirMadan'   this player is Mir Madan
 *   as 'maybe'      this player is either Mir Madan or Ghoseti Begum
 */
export function knowledgeOf(game, meId) {
  const { order, characters, options } = game;
  const me = characters.get(meId);
  // A character's power only counts when the host switched it on.
  const active = (name) => Boolean(options[name]);
  const holder = (name) => order.find((id) => characters.get(id) === name);
  const isHidden = (id, name) => active(name) && characters.get(id) === name;
  const company = order.filter((id) => CHARACTERS[characters.get(id)] === 'eic');
  const seen = [];

  // 1. The Company's people see each other. Umichand keeps his eyes closed.
  const awake = company.filter((id) => !isHidden(id, 'umichand'));
  if (awake.includes(meId)) {
    for (const id of awake) if (id !== meId) seen.push({ id, as: 'eic' });

    // 2. Umichand raises a thumb, and the Company sees him.
    if (active('umichand')) seen.push({ id: holder('umichand'), as: 'umichand' });
  }

  // 3. The Company raises thumbs for Mir Madan. Rai Durlabh does not.
  if (me === 'mirMadan') {
    for (const id of company) if (!isHidden(id, 'raiDurlabh')) seen.push({ id, as: 'eic' });
  }

  // 4. Mir Madan raises a thumb for Mohan Lal, and so does Ghoseti Begum.
  if (me === 'mohanLal' && active('mohanLal')) {
    const thumbs = order.filter(
      (id) => characters.get(id) === 'mirMadan' || isHidden(id, 'ghosetiBegum'),
    );
    for (const id of thumbs) seen.push({ id, as: thumbs.length > 1 ? 'maybe' : 'mirMadan' });
  }

  // Seat order, so that the order of the list gives nothing away.
  return seen.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
