import { MicIcon, useVoiceOf } from './Voice.jsx';

const segmenter = globalThis.Intl?.Segmenter ? new Intl.Segmenter('bn', { granularity: 'grapheme' }) : null;
const initial = (name) => (segmenter ? segmenter.segment(name)[Symbol.iterator]().next().value.segment : [...name][0]);

export function Token({ player }) {
  const { inCall, muted, talking } = useVoiceOf(player.id);
  return (
    <span className={talking ? 'token talking' : 'token'} aria-hidden="true">
      {initial(player.name)}
      <span className={player.online ? 'dot on' : 'dot'} />
      {inCall && <span className={muted ? 'token-mic muted' : 'token-mic'}><MicIcon off={muted} /></span>}
    </span>
  );
}

/**
 * Everyone at the table, in turn order.
 * note(id): small line under the name. mark(id): 'yes' or 'no', the vote.
 * pick: { chosen, toggle, can } turns the rows into choices.
 */
export default function Players({ state, note, mark, pick }) {
  const { game } = state;
  const byId = new Map(state.players.map((p) => [p.id, p]));
  return (
    <ul className="players">
      {game.order.map((id) => {
        const player = byId.get(id);
        const chosen = pick?.chosen.includes(id);
        const stamp = mark?.(id);
        const senapati = id === game.senapatiId;
        const inside = (
          <>
            <Token player={player} />
            <span className="player-text">
              <span className="player-name">
                {player.name}
                {id === state.me && <span className="you"> (you)</span>}
              </span>
              <span className="player-note">
                {senapati && <span className="senapati" lang="bn">সেনাপতি</span>}
                {game.spy?.holder === id && <span className="spy" lang="bn">গুপ্তচর</span>}
                {stamp && <span className={`stamp stamp-${stamp}`}>{stamp === 'yes' ? 'Yes' : 'No'}</span>}
                {!player.online && <span>Offline</span>}
                {note?.(id) && <span>{note(id)}</span>}
              </span>
            </span>
          </>
        );
        const className = ['player', senapati && 'is-senapati', chosen && 'is-chosen', game.team.includes(id) && 'is-team', stamp && `voted-${stamp}`]
          .filter(Boolean)
          .join(' ');
        return (
          <li key={id}>
            {pick ? (
              <button type="button" className={className} aria-pressed={chosen} disabled={!pick.can(id)} onClick={() => pick.toggle(id)}>
                {inside}
              </button>
            ) : (
              <div className={className}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
