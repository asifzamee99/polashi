import { act } from '../net.js';
import { REASONS, ROLES } from '../text.js';
import Disc from './Disc.jsx';
import History from './History.jsx';
import { Token } from './Players.jsx';

export default function GameOver({ state }) {
  const { game } = state;
  const { over } = game;
  const nawab = over.winner === 'nawab';
  const byId = new Map(state.players.map((p) => [p.id, p]));
  const host = byId.get(state.hostId);
  const sides = [
    ['nawab', "The Nawab's side"],
    ['eic', 'The East India Company'],
  ];
  const sideOf = (id) => (['mirMadan', 'loyalist'].includes(over.roles[id]) ? 'nawab' : 'eic');

  return (
    <div className="over">
      <section className={`verdict-panel ${over.winner}`}>
        <Disc face={nawab ? 'success' : 'betrayal'} />
        <h2 lang="bn">{nawab ? 'নবাবের জয়' : 'কোম্পানির জয়'}</h2>
        <p><b>{nawab ? 'The Nawab wins' : 'The East India Company wins'}</b></p>
        <p>{REASONS[over.reason](byId.get(over.accusedId)?.name)}</p>
        {state.hostId === state.me ? (
          <button type="button" className="primary big" onClick={() => act('host:lobby')}>Play again in this room</button>
        ) : (
          <p className="muted">{host?.name} can start another game in this room.</p>
        )}
      </section>
      <section className="roles">
        {sides.map(([side, title]) => (
          <div key={side}>
            <h3 className={side}>{title}</h3>
            <ul>
              {game.order.filter((id) => sideOf(id) === side).map((id) => (
                <li key={id} className={['mirMadan', 'mirJafar'].includes(over.roles[id]) ? 'named' : ''}>
                  <Token player={byId.get(id)} />
                  <span className="player-text">
                    <span className="player-name">{byId.get(id).name}{id === state.me && <span className="you"> (you)</span>}</span>
                    <span className="player-note">{ROLES[over.roles[id]].en}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section>
        <h2 className="section-title">How it went</h2>
        <History state={state} />
      </section>
    </div>
  );
}
