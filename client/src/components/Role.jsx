import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, SIDES, adviceFor } from '../text.js';
import { CharacterCard } from './Card.jsx';

/** What the night told this player, in words. */
function knowledge({ my, options }) {
  const { character, faction, power, known } = my;
  if (character === 'mirMadan') {
    return {
      title: "The Company's people",
      note: options.raiDurlabh
        ? 'Rai Durlabh is with the Company too, but he is hidden from you. You are not told which of these is Mir Jafar.'
        : 'You are not told which of them is Mir Jafar.',
    };
  }
  if (character === 'umichand' && power) {
    return {
      title: 'You are not told anyone',
      note: "The Company's people know that you are Umichand. You have to find them yourself.",
    };
  }
  if (faction === 'eic') return { title: 'With you in the Company' };
  if (known.length > 1) {
    return {
      title: 'One of these two is Mir Madan',
      note: 'The other is Ghoseti Begum, who is with the Company.',
    };
  }
  return { title: known.length ? 'This is Mir Madan' : 'You are not told anyone' };
}

export function RoleDetails({ state }) {
  const { my, options } = state.game;
  const { bn, en } = CHARACTERS[my.character];
  const name = (id) => state.players.find((p) => p.id === id)?.name;
  const told = my.known && knowledge(state.game);
  return (
    <div className={`role-details side-${my.faction} ${told ? 'with-known' : ''}`}>
      <CharacterCard character={my.character} off={!my.power} />
      <div className="role-text">
        <h2 lang="bn">{bn}</h2>
        <p className="role-name">{en}</p>
        <p className="role-side">{SIDES[my.faction].on}</p>
        {told && (
          <div className={my.character === 'mohanLal' ? 'role-known' : 'role-known known-eic'}>
            <h3>{told.title}</h3>
            {my.known.length > 0 && (
              <ul>
                {my.known.map(({ id, as }) => (
                  <li key={id}>{name(id)}{as === 'umichand' && <span> is Umichand</span>}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {told?.note && <p className="role-advice">{told.note}</p>}
      {told && <p className="role-advice muted">{adviceFor(my, options)}</p>}
      {my.checks?.length > 0 && (
        <div className="role-checks">
          <h3>What you saw as the Spy</h3>
          {my.checks.map((c) => (
            <p key={c.chapter}>
              {name(c.targetId)}: <b className={c.faction}>{SIDES[c.faction].on}</b>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

const TAP_MS = 350;
const PEEK_MS = 6000;

/** Hold to look and let go to hide. A quick tap shows it for a few seconds instead. */
export function RolePeek({ state }) {
  const [mode, setMode] = useState(null); // null, 'hold' or 'peek'
  const downAt = useRef(0);

  useEffect(() => {
    if (!mode) return undefined;
    const hide = () => setMode(null);
    const timer = mode === 'peek' ? setTimeout(hide, PEEK_MS) : null;
    // Never leave it showing on a phone that is put down or switched to another app.
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [mode]);

  return (
    <>
      <button
        type="button"
        className="peek-button"
        aria-expanded={Boolean(mode)}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (mode === 'peek') {
            downAt.current = 0;
            return setMode(null);
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          downAt.current = Date.now();
          setMode('hold');
        }}
        onPointerUp={() => {
          if (!downAt.current) return;
          setMode(Date.now() - downAt.current < TAP_MS ? 'peek' : null);
        }}
        onPointerCancel={() => setMode(null)}
        onKeyDown={(e) => {
          if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          if (mode) setMode(null);
          else setMode('peek');
        }}
      >
        {mode ? 'Let go or tap to hide' : 'Hold to see your card'}
      </button>
      {mode && (
        <div className="peek-sheet" onClick={() => setMode(null)} role="status">
          <RoleDetails state={state} />
        </div>
      )}
    </>
  );
}
