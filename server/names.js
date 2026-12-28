import { GameError } from './errors.js';

const MAX_LENGTH = 16;
const segmenter = new Intl.Segmenter('bn', { granularity: 'grapheme' });

/** Tidies a display name. Bengali joiners (ZWJ, ZWNJ) are kept: some spellings need them. */
export function cleanName(raw) {
  if (typeof raw !== 'string' || raw.length > 200) throw new GameError('BAD_NAME', 'Enter a name.');
  const name = raw
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/(?![\u200c\u200d])\p{Cf}/gu, '') // direction overrides and other invisibles
    .replace(/\s+/gu, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(name)) {
    throw new GameError('BAD_NAME', 'Enter a name with at least one letter or number.');
  }
  // Letters counted as people see them, so ক্ষ is one. Code points are capped too,
  // because a single letter can carry any number of stacked marks.
  if ([...segmenter.segment(name)].length > MAX_LENGTH || [...name].length > MAX_LENGTH * 4) {
    throw new GameError('BAD_NAME', `Keep the name to ${MAX_LENGTH} letters.`);
  }
  return name;
}

/** Two names that look the same share a key, whatever their case, width or joiners. */
export const nameKey = (name) =>
  name.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ');
