import { act, toast } from '../net.js';
import { count } from '../text.js';
import Options from './Options.jsx';
import { Token } from './Players.jsx';
import { copyLink, roomLink } from './RoomMenu.jsx';

export default function Lobby({ state }) {
  const { players, limits, code, split, fit } = state;
  const isHost = state.hostId === state.me;
  const missing = limits.min - players.length;
  const away = players.filter((p) => !p.online);
  const blocked =
    missing > 0 ? `${count(missing, 'more player')} needed` : away.length ? `Waiting for ${away.map((p) => p.name).join(', ')}`
      : fit?.overfull ? 'Too many special characters are on' : null;

  const share = async () => {
    try {
      await navigator.share({ title: 'পলাশী', text: `Join my Polashi table, room ${code}`, url: roomLink(code) });
    } catch (err) {
      if (err.name !== 'AbortError') toast('Sharing did not work. Copy the link instead.');
    }
  };

  return (
    <div className="lobby">
      <section className="invite">
        <p>Room code</p>
        <p className="invite-code">{code}</p>
        <p className="invite-link">{roomLink(code)}</p>
        <div className="row">
          <button type="button" className="primary" onClick={() => copyLink(code)}>Copy link</button>
          {navigator.share && <button type="button" onClick={share}>Share</button>}
        </div>
      </section>

      <section>
        <h2 className="section-title">
          At the table <span className="muted">{players.length} of {limits.max}</span>
        </h2>
        <ul className="lobby-players">
          {players.map((p) => (
            <li key={p.id}>
              <Token player={p} />
              <span className="player-text">
                <span className="player-name">{p.name}{p.id === state.me && <span className="you"> (you)</span>}</span>
                <span className="player-note">
                  {p.id === state.hostId && <span className="brass">Host</span>}
                  {!p.online && <span>Offline</span>}
                </span>
              </span>
              {isHost && p.id !== state.me && (
                <button type="button" className="quiet" aria-label={`Remove ${p.name}`} onClick={() => act('host:kick', { id: p.id })}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {split && (
          <p className="muted">
            With {players.length} players: <b className="nawab">{split.nawab} for the Nawab</b>, <b className="eic">{split.eic} for the Company</b>.
          </p>
        )}
      </section>

      <Options state={state} />

      <div className="lobby-start">
        {isHost ? (
          <button type="button" className="primary big" disabled={Boolean(blocked)} onClick={() => act('host:start')}>
            {blocked ?? 'Start the game'}
          </button>
        ) : (
          <p role="status">{blocked ?? 'Waiting for the host to start the game.'}</p>
        )}
      </div>
    </div>
  );
}
