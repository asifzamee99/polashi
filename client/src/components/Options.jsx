// The lobby's choice of special characters and the Spy variant.
import { act } from '../net.js';
import { CHARACTERS, POWERS, SIDES, count } from '../text.js';
import { CardThumb } from './Card.jsx';

function Switch({ name, on, isHost, label }) {
  if (!isHost) return <span className={on ? 'switch-state on' : 'switch-state'}>{on ? 'On' : 'Off'}</span>;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="switch"
      onClick={() => act('host:option', { name, on: !on })}
    />
  );
}

export default function Options({ state }) {
  const { options, fit, players, spyPlayers } = state;
  const isHost = state.hostId === state.me;
  const n = players.length;

  return (
    <section className="options">
      <h2 className="section-title">Special characters</h2>
      <p className="muted">
        {isHost
          ? 'Mir Madan and Mir Jafar are always in. Switch on any others you want; leave them all off for the basic game.'
          : 'Mir Madan and Mir Jafar are always in. The host chooses the rest.'}
      </p>
      <ul>
        {POWERS.map((id) => {
          const c = CHARACTERS[id];
          return (
            <li key={id} className={options[id] ? 'option on' : 'option'}>
              <CardThumb character={id} />
              <span className="option-text">
                <b lang="bn">{c.bn}</b>
                <span>{c.en}, <span className={c.side}>{SIDES[c.side].en}</span></span>
                <span className="muted">{c.power}</span>
              </span>
              <Switch name={id} on={options[id]} isHost={isHost} label={c.en} />
            </li>
          );
        })}
      </ul>
      {options.ghosetiBegum && !options.mohanLal && (
        <p className="hint">Ghoseti Begum only fools Mohan Lal. Switch him on too, or her power does nothing.</p>
      )}
      {fit?.overfull && (
        <p className="warning">
          With {n} players there is room for only {count(fit.room[fit.overfull], 'special character')} on the{' '}
          {SIDES[fit.overfull].en} side. Switch some off.
        </p>
      )}

      <h2 className="section-title">Spy variant</h2>
      <div className={options.spy ? 'option on' : 'option'}>
        <span className="option-text">
          <b lang="bn">গুপ্তচর</b>
          <span>
            {n >= spyPlayers ? <span className="brass">Recommended with {n} players</span> : `Made for ${spyPlayers} or more players`}
          </span>
          <span className="muted">
            After chapters 2, 3 and 4, the Spy secretly checks one player's side. That player is the next Spy.
          </span>
        </span>
        <Switch name="spy" on={options.spy} isHost={isHost} label="Spy variant" />
      </div>
      {options.spy && (
        <p className="hint">
          {n >= spyPlayers
            ? 'The Spy strongly favours the Nawab. Special characters for the Company can help to balance it.'
            : `The Spy strongly favours the Nawab, and with fewer than ${spyPlayers} players even more so.`}
        </p>
      )}
    </section>
  );
}
