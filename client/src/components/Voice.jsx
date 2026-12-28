import { joinVoice, leaveVoice, toggleMute, unblock, useVoice } from '../voice.js';

export function MicIcon({ off }) {
  return (
    <svg viewBox="0 0 24 24" className="mic" aria-hidden="true">
      <rect x="9" y="2.5" width="6" height="11.5" rx="3" fill="currentColor" stroke="none" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" />
      {off && <path d="M4 3l16 18" className="mic-slash" />}
    </svg>
  );
}

/** In the top bar: joins the call, and then mutes and unmutes. */
export function VoiceButton() {
  const voice = useVoice();
  if (!voice.available) return null;
  if (voice.blocked) return <button type="button" className="voice-button wants" onClick={unblock}>Tap to hear</button>;
  if (voice.status === 'off') {
    const count = voice.members.length;
    return (
      <button type="button" className="voice-button" onClick={joinVoice} aria-label={`Join the voice chat${count ? `, ${count} in it` : ''}`}>
        <MicIcon /> Voice{count > 0 && ` ${count}`}
      </button>
    );
  }
  if (voice.status !== 'on') {
    return <button type="button" className="voice-button" disabled>{voice.status === 'joining' ? 'Joining…' : 'Rejoining…'}</button>;
  }
  return (
    <button type="button" className={voice.muted ? 'voice-button muted' : 'voice-button live'} aria-pressed={voice.muted} onClick={toggleMute}>
      <MicIcon off={voice.muted} /> {voice.muted ? 'Unmute' : 'Mute'}
    </button>
  );
}

/** In the menu: who is in the call, and the way out. */
export function VoiceMenu({ players }) {
  const voice = useVoice();
  if (!voice.available) return null;
  const inCall = players.filter((p) => voice.members.some((m) => m.id === p.id));
  return (
    <section className="voice-menu">
      <h3>Voice chat</h3>
      <p className="muted">
        {inCall.length ? `In the call: ${inCall.map((p) => p.name).join(', ')}.` : 'Nobody is in the call yet.'}{' '}
        Everyone in the call hears you.
      </p>
      {voice.status === 'off'
        ? <button type="button" onClick={joinVoice}>Join the voice chat</button>
        : <button type="button" onClick={leaveVoice}>Leave the voice chat</button>}
    </section>
  );
}

/** What a player's token shows: a ring while they talk, and a crossed-out mic while muted. */
export function useVoiceOf(id) {
  const voice = useVoice();
  const member = voice.members.find((m) => m.id === id);
  return { inCall: Boolean(member), muted: Boolean(member?.muted), talking: Boolean(voice.talking[id]) };
}
