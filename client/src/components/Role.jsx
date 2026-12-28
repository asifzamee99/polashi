import { useEffect, useRef, useState } from 'react';
import { ROLES } from '../text.js';
import Disc from './Disc.jsx';

export function RoleDetails({ state }) {
  const { my } = state.game;
  const role = ROLES[my.role];
  const name = (id) => state.players.find((p) => p.id === id)?.name;
  return (
    <div className={`role-details side-${my.faction}`}>
      <Disc face={my.faction === 'nawab' ? 'success' : 'betrayal'} />
      <h2 lang="bn">{role.bn}</h2>
      <p className="role-side">{role.side}</p>
      {my.eic && (
        <div className="role-known">
          <h3>{role.list}</h3>
          <ul>{my.eic.map((id) => <li key={id}>{name(id)}</li>)}</ul>
          {role.note && <p>{role.note}</p>}
        </div>
      )}
      <p>{role.about}</p>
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
        {mode ? 'Let go or tap to hide' : 'Hold to see your role'}
      </button>
      {mode && (
        <div className="peek-sheet" onClick={() => setMode(null)} role="status">
          <RoleDetails state={state} />
        </div>
      )}
    </>
  );
}
