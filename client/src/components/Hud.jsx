import { SIDES, bn } from '../text.js';
import Disc from './Disc.jsx';

export default function Hud({ game }) {
  return (
    <section className="hud" aria-label="Progress">
      <ol className="track">
        {game.track.map((c, i) => {
          const now = i + 1 === game.chapter && !c.winner;
          const label =
            `Chapter ${i + 1}: team of ${c.size}` +
            (c.betrayalsNeeded > 1 ? `, needs ${c.betrayalsNeeded} betrayals` : '') +
            (c.winner ? `, won by ${SIDES[c.winner].en}` : now ? ', now' : '');
          return (
            <li key={i} className={now ? 'chapter now' : 'chapter'} aria-label={label} aria-current={now ? 'step' : undefined}>
              {c.winner ? (
                <Disc face={c.winner === 'nawab' ? 'success' : 'betrayal'} />
              ) : (
                <span className="chapter-size">
                  <svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="3.4" r="2.6" /><path d="M1 11.5C1 8.4 3 7 6 7s5 1.4 5 4.5Z" /></svg>
                  {c.size}
                </span>
              )}
              <span className="chapter-name" lang="bn">অধ্যায় {bn(i + 1)}</span>
              {c.betrayalsNeeded > 1 && <span className="chapter-two">2 betrayals</span>}
            </li>
          );
        })}
      </ol>
      <div className="rejected" role="img" aria-label={`${game.failedProposals} of ${game.maxFailed} teams rejected in this chapter`}>
        <span>Rejected teams</span>
        <span className="rejected-dots">
          {Array.from({ length: game.maxFailed }, (_, i) => (
            <i key={i} className={i < game.failedProposals ? 'full' : i === game.maxFailed - 1 ? 'last' : ''} />
          ))}
        </span>
      </div>
    </section>
  );
}
