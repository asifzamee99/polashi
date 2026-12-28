import { useState } from 'react';
import { act, leaveRoom, toast } from '../net.js';
import Dialog from './Dialog.jsx';
import Rules from './Rules.jsx';
import { VoiceMenu } from './Voice.jsx';

export const roomLink = (code) => `${location.origin}/room/${code}`;

export async function copyLink(code) {
  const link = roomLink(code);
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    // Older phones and plain http: fall back to selecting the text.
    const box = Object.assign(document.createElement('textarea'), { value: link });
    (document.querySelector('dialog[open]') ?? document.body).append(box);
    box.select();
    const copied = document.execCommand('copy');
    box.remove();
    if (!copied) return toast(`Copy this link: ${link}`);
  }
  toast('Link copied', 'good');
}

/** A button that asks once more before doing something hard to undo. */
export function Confirm({ children, ask, onConfirm, className = 'danger' }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <button type="button" className={className} onClick={() => setAsking(true)}>{children}</button>;
  }
  return (
    <div className="confirm">
      <p>{ask}</p>
      <button type="button" className="danger" onClick={() => { setAsking(false); onConfirm(); }}>{children}</button>
      <button type="button" onClick={() => setAsking(false)}>Cancel</button>
    </div>
  );
}

export default function RoomMenu({ state, onClose }) {
  const [rules, setRules] = useState(false);
  const isHost = state.hostId === state.me;
  const host = state.players.find((p) => p.id === state.hostId);
  const others = state.players.filter((p) => p.id !== state.me);
  if (rules) return <Dialog title="How to play" onClose={() => setRules(false)}><Rules /></Dialog>;

  return (
    <Dialog title={`Room ${state.code}`} onClose={onClose}>
      <div className="menu">
        <button type="button" onClick={() => copyLink(state.code)}>Copy link</button>
        <button type="button" onClick={() => setRules(true)}>How to play</button>
        <VoiceMenu players={state.players} />
        {isHost ? (
          <>
            <h3>Make someone else the host</h3>
            <ul className="menu-players">
              {others.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={!p.online} onClick={() => act('host:transfer', { id: p.id })}>
                    {p.name}{!p.online && ' (offline)'}
                  </button>
                </li>
              ))}
            </ul>
            {state.game && state.phase !== 'over' && (
              <Confirm
                ask="This stops the game for everyone and goes back to the lobby. Roles are dealt again."
                onConfirm={() => act('host:lobby').then((r) => r.ok && onClose())}
              >
                End this game
              </Confirm>
            )}
          </>
        ) : (
          <p className="muted">{host?.name} is the host. If they stay offline, the next player takes over.</p>
        )}
        <Confirm
          ask={state.game && state.phase !== 'over'
            ? 'The game needs your vote, so it will wait for you. You can come back from the start page.'
            : 'You can join again with the link.'}
          onConfirm={leaveRoom}
        >
          Leave the room
        </Confirm>
      </div>
    </Dialog>
  );
}
