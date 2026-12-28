// The character cards. Vite gives every picture its own hashed address.
import { CHARACTERS } from '../text.js';
import Disc from './Disc.jsx';

const files = import.meta.glob('../cards/*.webp', { eager: true, query: '?url', import: 'default' });
const url = (name) => files[`../cards/${name}.webp`];

/** A character card. `off` covers the printed power when the host left it switched off. */
export function CharacterCard({ character, off, className = '' }) {
  const { bn, en } = CHARACTERS[character];
  return (
    <span className={`card ${className}`}>
      <img src={url(character)} alt={`${en} (${bn})`} width="640" height="960" draggable="false" />
      {off && <span className="card-off">Power off in this game</span>}
    </span>
  );
}

export const CardThumb = ({ character }) => (
  <img className="card-thumb" src={url(`${character}-small`)} alt="" width="160" height="240" loading="lazy" draggable="false" />
);

export const CardBack = () => (
  <span className="card card-back"><Disc face="back" /></span>
);

/** Fetches a picture ahead of time, so that the card turns over without a pause. */
export const preloadCard = (character) => {
  new Image().src = url(character);
};
