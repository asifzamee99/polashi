// The screens before you have a seat: home, join, and a room that is gone.
import { useEffect, useState } from 'react';
import { createRoom, go, joinRoom, send, useNet } from '../net.js';
import { lastName, seats } from '../storage.js';
import Disc from './Disc.jsx';
import Rules from './Rules.jsx';
import Dialog from './Dialog.jsx';

function Masthead({ small }) {
  return (
    <header className={small ? 'mast mast-small' : 'mast'}>
      <div className="fan">
        <Disc face="success" />
        <Disc face="betrayal" />
        <Disc face="back" />
      </div>
      <h1 lang="bn">পলাশী</h1>
      {!small && <p>A game of loyalty and betrayal for 5 to 10 friends.</p>}
    </header>
  );
}

function NameField({ value, onChange, autoFocus }) {
  return (
    <label className="field">
      <span>Your name</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="বাংলা or English"
        maxLength={60}
        autoComplete="nickname"
        autoFocus={autoFocus}
        enterKeyHint="go"
      />
    </label>
  );
}

function useSubmit(run) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await run();
    setBusy(false);
    if (res && !res.ok) setError(res.error);
  };
  return { error, setError, busy, submit };
}

export function Home() {
  const { notice, connected } = useNet();
  const [name, setName] = useState(lastName.get);
  const [code, setCode] = useState('');
  const [rules, setRules] = useState(false);
  const back = seats.last();
  const create = useSubmit(() => {
    lastName.set(name.trim());
    return createRoom(name);
  });
  const find = useSubmit(async () => {
    const res = await send('room:peek', { code });
    if (res.ok) go(res.code);
    return res;
  });

  return (
    <main className="entry">
      <Masthead />
      {notice && <p className="notice" role="status">{notice}</p>}
      {back && (
        <button type="button" className="return" onClick={() => go(back)}>
          Return to room <strong>{back}</strong>
        </button>
      )}
      <form onSubmit={create.submit}>
        <NameField value={name} onChange={setName} />
        <button className="primary" disabled={!name.trim() || create.busy || !connected}>
          {connected ? 'Create a room' : 'Connecting…'}
        </button>
        {create.error && <p className="error" role="alert">{create.error}</p>}
      </form>
      <form onSubmit={find.submit} className="join-code">
        <label className="field">
          <span>Have a code?</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4))}
            placeholder="ABCD"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck="false"
          />
        </label>
        <button disabled={code.length !== 4 || find.busy || !connected}>Find room</button>
        {find.error && <p className="error" role="alert">{find.error}</p>}
      </form>
      <button type="button" className="quiet" onClick={() => setRules(true)}>How to play</button>
      {rules && <Dialog title="How to play" onClose={() => setRules(false)}><Rules /></Dialog>}
    </main>
  );
}

export function Join({ code }) {
  const { notice, connected } = useNet();
  const [name, setName] = useState(lastName.get);
  const [room, setRoom] = useState(null);
  const join = useSubmit(() => {
    lastName.set(name.trim());
    return joinRoom(code, name);
  });

  // Look the room up first, and keep looking while a game there is still going on.
  useEffect(() => {
    if (!connected) return undefined;
    let timer;
    let live = true;
    const look = async () => {
      const res = await send('room:peek', { code });
      if (!live) return;
      setRoom(res);
      if (res.ok && res.inProgress) timer = setTimeout(look, 10_000);
    };
    look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code, connected]);

  if (room && !room.ok && room.code === 'NO_ROOM') return <Gone code={code} />;

  return (
    <main className="entry">
      <Masthead small />
      <h2 className="room-title">Room {code}</h2>
      {notice && <p className="notice" role="status">{notice}</p>}
      {room?.inProgress ? (
        <p className="notice" role="status">
          A game is being played in this room. Keep this page open: you can join when it ends and the host goes back to the lobby.
        </p>
      ) : (
        <form onSubmit={join.submit}>
          <NameField value={name} onChange={setName} autoFocus />
          <button className="primary" disabled={!name.trim() || join.busy || !connected}>
            {connected ? 'Join the table' : 'Connecting…'}
          </button>
          {join.error && <p className="error" role="alert">{join.error}</p>}
        </form>
      )}
      <button type="button" className="quiet" onClick={() => go(null)}>Go to the start page</button>
    </main>
  );
}

export function Gone({ code }) {
  return (
    <main className="entry">
      <Masthead small />
      <h2 className="room-title">Room {code} is closed</h2>
      <p>Rooms close after about two hours without play, or when the server restarts. Create a new one and share its link.</p>
      <button type="button" className="primary" onClick={() => go(null)}>Go to the start page</button>
    </main>
  );
}

export function Waiting({ text }) {
  return (
    <main className="entry">
      <Masthead small />
      <p role="status">{text}</p>
    </main>
  );
}
