// The notes everyone would otherwise keep on paper. Only things the whole table has seen.
import { SIDES, bn, count } from '../text.js';
import Disc from './Disc.jsx';
import VoteBoard from './VoteBoard.jsx';

export function ChapterNotes({ state }) {
  const { game } = state;
  const name = new Map(state.players.map((p) => [p.id, p.name]));
  return (
    <section className="notes">
      <h2 className="section-title">Chapter notes</h2>
      {game.chapters.length === 0 && <p className="muted">Who went on each chapter, and which side won it, will be listed here.</p>}
      <ol>
        {game.chapters.map((c) => (
          <li key={c.chapter} className={`note-${c.winner}`}>
            <Disc face={c.winner === 'nawab' ? 'success' : 'betrayal'} />
            <div>
              <p className="note-head">
                <span lang="bn">অধ্যায় {bn(c.chapter)}</span>
                <b className={c.winner}>{SIDES[c.winner].en} won</b>
              </p>
              <ul className="note-team" aria-label="Team">
                {c.team.map((id) => <li key={id}>{name.get(id)}{id === state.me && ' (you)'}</li>)}
              </ul>
              <p className="muted">{count(c.successes, 'success', 'successes')}, {count(c.betrayals, 'betrayal')}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The latest vote stays on screen until the next one. */
export function LastVote({ state }) {
  const last = state.game.proposals.at(-1);
  if (!last) return null;
  const name = (id) => state.players.find((p) => p.id === id)?.name;
  return (
    <section className="last-vote">
      <h2 className="section-title">Latest vote</h2>
      <p>
        <b>{name(last.senapatiId)}</b> proposed {last.team.map(name).join(', ')} for chapter {last.chapter}.{' '}
        <b className={last.approved ? 'nawab' : 'eic'}>{last.approved ? 'Approved' : 'Rejected'}</b>
      </p>
      <VoteBoard state={state} proposal={last} />
    </section>
  );
}
