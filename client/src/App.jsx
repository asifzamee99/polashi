import { useEffect, useRef, useState } from 'react';
import { useNet } from './net.js';
import { toTop } from './scroll.js';
import Dialog from './components/Dialog.jsx';
import { Gone, Home, Join, Waiting } from './components/Entry.jsx';
import GameOver from './components/GameOver.jsx';
import History from './components/History.jsx';
import Hud from './components/Hud.jsx';
import Lobby from './components/Lobby.jsx';
import { Assassinate, Mission, MissionResult, Propose, Reveal, Vote, VoteResult } from './components/Phases.jsx';
import { RolePeek } from './components/Role.jsx';
import { ChapterNotes, LastVote } from './components/Notes.jsx';
import RoomMenu from './components/RoomMenu.jsx';
import { SpyChoose, SpyLook, SpyReturn } from './components/SpyPhases.jsx';
import { VoiceButton } from './components/Voice.jsx';
import { leaveVoice } from './voice.js';

const PHASES = {
  reveal: Reveal,
  propose: Propose,
  vote: Vote,
  voteResult: VoteResult,
  mission: Mission,
  missionResult: MissionResult,
  spyChoose: SpyChoose,
  spyReturn: SpyReturn,
  spyLook: SpyLook,
  assassinate: Assassinate,
};

/** True when the table is waiting for this player. */
function myTurn({ game, me, phase }) {
  if (!game) return false;
  if (phase === 'reveal') return game.my.stage < 3;
  if (phase === 'vote') return !game.done.includes(me);
  if (phase === 'propose') return game.senapatiId === me;
  if (phase === 'spyChoose' || phase === 'spyLook') return game.spy.holder === me;
  if (phase === 'spyReturn') return game.spy.target === me;
  if (phase === 'mission') return game.team.includes(me) && !game.my.played;
  return false;
}

export default function App() {
  const net = useNet();
  return (
    <>
      <Screen net={net} />
      <Toasts toast={net.toast} />
    </>
  );
}

/** A popover, so that messages also show above an open dialog. */
function Toasts({ toast }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el.showPopover) return; // older browsers: plain fixed box
    if (el.matches(':popover-open')) el.hidePopover();
    if (toast) el.showPopover();
  }, [toast]);
  return (
    <div className="toasts" popover="manual" aria-live="polite" ref={ref}>
      {toast && <p className={`toast ${toast.tone}`}>{toast.text}</p>}
    </div>
  );
}

function Screen({ net }) {
  const { code, seat, state } = net;
  if (!code) return <Home />;
  if (seat === 'gone') return <Gone code={code} />;
  if (seat === 'none') return <Join key={code} code={code} />;
  if (!state || state.code !== code) return <Waiting text={net.connected ? 'Taking your seat…' : 'Connecting…'} />;
  return <Room net={net} state={state} />;
}

function Room({ net, state }) {
  const [menu, setMenu] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const { game, phase } = state;
  const yours = myTurn(state);

  // For anyone who has the game in a background tab behind a voice call.
  useEffect(() => {
    document.title = yours ? 'Your turn | পলাশী' : `${state.code} | পলাশী`;
    return () => {
      document.title = 'পলাশী (Polashi)';
    };
  }, [yours, state.code]);

  useEffect(toTop, [phase]);
  useEffect(() => leaveVoice, []); // leaving the room's screen ends the call

  const Phase = PHASES[phase];
  const playing = Boolean(Phase);
  return (
    <div className={`room phase-${phase} ${playing ? 'playing' : ''}`}>
      <header className="topbar">
        <span className="brand" lang="bn">পলাশী</span>
        <span className="topbar-code"><span className="topbar-word">Room </span>{state.code}</span>
        <VoiceButton />
        <button type="button" className="quiet" onClick={() => setMenu(true)}>Menu</button>
      </header>
      {!net.connected && <p className="offline" role="status">Connection lost. Reconnecting…</p>}
      {game && <Hud game={game} />}
      <main className="stage">
        {phase === 'lobby' && <Lobby state={state} />}
        {phase === 'over' && <GameOver state={state} />}
        {/* The key gives each round a fresh screen: no leftover choices. */}
        {playing && <Phase key={`${phase}${game.turn}${game.senapatiId}`} state={state} />}
      </main>
      {playing && phase !== 'reveal' && (
        <aside className="side" aria-label="Notes">
          <ChapterNotes state={state} />
          <LastVote state={state} />
        </aside>
      )}
      {/* The card has its own place on screen until this player is ready. */}
      {playing && (phase !== 'reveal' || game.my.stage === 3) && (
        <nav className="bottombar" aria-label="Your card and the notes">
          <RolePeek state={state} />
          <button type="button" onClick={() => setDrawer(true)}>Notes</button>
        </nav>
      )}
      {drawer && playing && (
        <Dialog title="Chapters and votes" onClose={() => setDrawer(false)}><History state={state} /></Dialog>
      )}
      {menu && <RoomMenu state={state} onClose={() => setMenu(false)} />}
    </div>
  );
}
