import { SIDES, bn, count } from '../text.js';
import Disc from './Disc.jsx';

/** Every resolved proposal and chapter so far, newest chapter first. */
export default function History({ state }) {
  const { game } = state;
  const names = new Map(state.players.map((p) => [p.id, p.name]));
  const list = (ids) => ids.map((id) => names.get(id)).join(', ');
  const numbers = [...new Set(game.proposals.map((p) => p.chapter))].reverse();
  if (!numbers.length) return <p className="muted">No votes yet. Every team and vote will be listed here.</p>;

  return (
    <div className="history">
      {numbers.map((n) => {
        const done = game.chapters.find((c) => c.chapter === n);
        const check = game.spy?.checks.find((c) => c.chapter === n);
        return (
          <section key={n}>
            <h3>
              <span lang="bn">অধ্যায় {bn(n)}</span>
              {done && <span className={done.winner}>{SIDES[done.winner].en} won</span>}
            </h3>
            {done && (
              <div className="history-pile">
                {done.pile.map((card, i) => <Disc key={i} face={card} />)}
                <span>
                  {count(done.successes, 'success', 'successes')}, {count(done.betrayals, 'betrayal')}
                </span>
              </div>
            )}
            {check && (
              <p className="history-spy">
                Afterwards the Spy, <b>{names.get(check.spyId)}</b>, checked <b>{names.get(check.targetId)}</b>.
              </p>
            )}
            <ol className="history-votes">
              {game.proposals.filter((p) => p.chapter === n).map((p) => (
                <li key={p.attempt}>
                  <p>
                    <b>{names.get(p.senapatiId)}</b> proposed {list(p.team)}.{' '}
                    <span className={p.approved ? 'nawab' : 'eic'}>
                      {p.approved ? 'Approved' : 'Rejected'}, {p.yes} to {p.no}
                    </span>
                  </p>
                  <dl>
                    <div><dt>Yes</dt><dd>{list(game.order.filter((id) => p.votes[id])) || 'Nobody'}</dd></div>
                    <div><dt>No</dt><dd>{list(game.order.filter((id) => !p.votes[id])) || 'Nobody'}</dd></div>
                  </dl>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
