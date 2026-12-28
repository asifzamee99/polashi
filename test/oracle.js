/** The rules of the night written out again, one character at a time, to check the real ones against. */
export function expectedKnowledge(characters, options, me) {
  const who = characters.get(me);
  const all = [...characters].filter(([id]) => id !== me);
  const company = all.filter(([, c]) => ['mirJafar', 'raiDurlabh', 'umichand', 'ghosetiBegum'].includes(c));
  if (who === 'mirMadan') {
    return company.filter(([, c]) => !(c === 'raiDurlabh' && options.raiDurlabh)).map(([id]) => [id, 'eic']);
  }
  if (who === 'mohanLal' && options.mohanLal) {
    const madan = all.filter(([, c]) => c === 'mirMadan').map(([id]) => id);
    if (!options.ghosetiBegum) return madan.map((id) => [id, 'mirMadan']);
    const ghoseti = all.filter(([, c]) => c === 'ghosetiBegum').map(([id]) => id);
    return [...madan, ...ghoseti].map((id) => [id, 'maybe']);
  }
  if (who === 'umichand' && options.umichand) return [];
  if (['mirJafar', 'raiDurlabh', 'umichand', 'ghosetiBegum'].includes(who)) {
    return company.map(([id, c]) => [id, c === 'umichand' && options.umichand ? 'umichand' : 'eic']);
  }
  return [];
}
