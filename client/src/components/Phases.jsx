// What the middle of the table shows in each phase, together with the player list.
import { useEffect, useState } from 'react';
import { act } from '../net.js';
import { SIDES, bn, count } from '../text.js';
import Disc from './Disc.jsx';
import Players from './Players.jsx';
import { RoleDetails } from './Role.jsx';

function Panel({ bnTitle, children }) {
  return (
    <section className="panel">
      <h2 lang="bn">{bnTitle}</h2>
      {children}
    </section>
  );
}

const useNames = (state) => (id) => state.players.find((p) => p.id === id)?.name;
const isHost = (state) => state.hostId === state.me;

/** Blocks double taps while an answer is on its way. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (event, data) => {
    if (busy) return;
    setBusy(true);
    await act(event, data);
    setBusy(false);
  };
  return [busy, run];
}

export function Reveal({ state }) {
  const { game } = state;
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const [busy, run] = useAction();
  const ready = game.done.includes(state.me);
  useEffect(() => {
    const hide = () => setOpen(false);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, []);
  const waiting = game.order.length - game.done.length;

  return (
    <>
      <Panel bnTitle="তোমার পরিচয়">
        {!ready ? (
          <>
            <p>Make sure nobody can see your screen, then turn your card over.</p>
            <button
              type="button"
              className={open ? 'role-card open' : 'role-card'}
              aria-expanded={open}
              onClick={() => { setOpen(!open); setSeen(true); }}
            >
              {open ? <RoleDetails state={state} /> : <Disc face="back" />}
              <span className="role-card-hint">{open ? 'Tap to hide' : 'Tap to see your role'}</span>
            </button>
            <button type="button" className="primary big" disabled={!seen || busy} onClick={() => run('game:ready')}>
              I've seen my role
            </button>
          </>
        ) : (
          <p role="status">Waiting for {count(waiting, 'player')} to look at their role.</p>
        )}
        {isHost(state) && ready && (
          <button type="button" className="quiet" onClick={() => run('host:forceReady')}>Start without waiting</button>
        )}
      </Panel>
      <Players state={state} note={(id) => (game.done.includes(id) ? 'Ready' : null)} />
    </>
  );
}

export function Propose({ state }) {
  const { game } = state;
  const name = useNames(state);
  const [team, setTeam] = useState([]);
  const [busy, run] = useAction();
  const mine = game.senapatiId === state.me;
  const left = game.teamSize - team.length;
  const senapati = state.players.find((p) => p.id === game.senapatiId);
  const risk = game.failedProposals === game.maxFailed - 1;
  const toggle = (id) => setTeam((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  return (
    <>
      <Panel bnTitle="দল গঠন পর্ব">
        {mine ? (
          <>
            <p>You are the Senapati. Choose <b>{game.teamSize} players</b> for chapter {game.chapter}. You can choose yourself.</p>
            <button type="button" className="primary big" disabled={left !== 0 || busy} onClick={() => run('game:propose', { team })}>
              {left > 0 ? `Choose ${left} more` : 'Propose this team'}
            </button>
          </>
        ) : (
          <p role="status">
            <b className="brass">{name(game.senapatiId)}</b> is choosing {game.teamSize} players for chapter {game.chapter}.
          </p>
        )}
        {risk && <p className="warning">Four teams were rejected. If this one is too, the Company wins the game.</p>}
        {!mine && isHost(state) && !senapati.online && (
          <button type="button" onClick={() => run('host:skipSenapati')}>
            {senapati.name} is offline: pass the token on
          </button>
        )}
      </Panel>
      <Players
        state={state}
        pick={mine ? { chosen: team, toggle, can: (id) => team.includes(id) || left > 0 } : null}
      />
    </>
  );
}

function TeamLine({ state }) {
  const name = useNames(state);
  return (
    <ul className="team-line" aria-label="Proposed team">
      {state.game.team.map((id) => <li key={id}>{name(id)}</li>)}
    </ul>
  );
}

export function Vote({ state }) {
  const { game } = state;
  const name = useNames(state);
  const [busy, run] = useAction();
  const vote = (approve) => run('game:vote', { approve, turn: game.turn });
  const waiting = game.order.length - game.done.length;

  return (
    <>
      <Panel bnTitle="ভোট">
        <p><b className="brass">{name(game.senapatiId)}</b> proposes this team for chapter {game.chapter}:</p>
        <TeamLine state={state} />
        {game.myVote === null ? (
          <div className="choice">
            <button type="button" className="yes" disabled={busy} onClick={() => vote(true)}><span lang="bn">হ্যাঁ</span> Yes</button>
            <button type="button" className="no" disabled={busy} onClick={() => vote(false)}><span lang="bn">না</span> No</button>
          </div>
        ) : (
          <p role="status">
            You voted <b className={game.myVote ? 'nawab' : 'eic'}>{game.myVote ? 'Yes' : 'No'}</b>. Waiting for {count(waiting, 'more vote')}.
          </p>
        )}
      </Panel>
      <Players state={state} note={(id) => (game.done.includes(id) ? 'Voted' : null)} />
    </>
  );
}

export function VoteResult({ state }) {
  const { game } = state;
  const last = game.proposals.at(-1);
  const [busy, run] = useAction();
  const lost = !last.approved && game.failedProposals >= game.maxFailed;
  return (
    <>
      <Panel bnTitle={last.approved ? 'দল অনুমোদিত' : 'দল বাতিল'}>
        <p role="status">
          <b className={last.approved ? 'nawab' : 'eic'}>{last.approved ? 'The team is approved' : 'The team is rejected'}</b>,{' '}
          {last.yes} yes to {last.no} no.{' '}
          {last.approved ? 'The chapter begins next.' : lost ? 'That was the fifth rejection.' : 'The Senapati token moves to the next player.'}
        </p>
        <TeamLine state={state} />
        {isHost(state) && (
          <button type="button" disabled={busy} onClick={() => run('host:continue', { phase: 'voteResult' })}>Continue</button>
        )}
      </Panel>
      <Players state={state} mark={(id) => (last.votes[id] ? 'yes' : 'no')} />
    </>
  );
}

export function Mission({ state }) {
  const { game } = state;
  const [busy, run] = useAction();
  const onTeam = game.team.includes(state.me);
  const played = game.done.includes(state.me);
  const loyal = game.my.faction === 'nawab';
  const waiting = game.team.length - game.done.length;
  const need = game.track[game.chapter - 1].betrayalsNeeded;
  const play = (card) => run('game:card', { card, turn: game.turn });

  return (
    <>
      <Panel bnTitle="অধ্যায় পর্ব">
        {onTeam && !played ? (
          <>
            <p>Play your card for chapter {game.chapter}. The cards are shuffled before anyone sees them.</p>
            <div className="choice cards">
              <button type="button" className="yes" disabled={busy} onClick={() => play('success')}>
                <Disc face="success" /><span lang="bn">সফল</span> Success
              </button>
              <button type="button" className="no" disabled={busy || loyal} onClick={() => play('betrayal')}>
                <Disc face="betrayal" /><span lang="bn">বিশ্বাসঘাতক</span> Betrayal
              </button>
            </div>
            {loyal && <p className="muted">The Nawab's side can only play Success.</p>}
          </>
        ) : (
          <p role="status">
            {played ? 'Your card is in. ' : 'The team is playing its cards. '}
            Waiting for {count(waiting, 'card')}.
          </p>
        )}
        {need > 1 && <p className="muted">The Company needs {need} betrayals to win this chapter.</p>}
      </Panel>
      <Players state={state} note={(id) => (!game.team.includes(id) ? null : game.done.includes(id) ? 'Card played' : 'On the team')} />
    </>
  );
}

export function MissionResult({ state }) {
  const { game } = state;
  const { reveal } = game;
  const [busy, run] = useAction();
  // Reconnecting in the middle picks the reveal up where everyone else is.
  const [startedAt] = useState(() => performance.now() - reveal.elapsedMs);
  const [elapsed, setElapsed] = useState(reveal.elapsedMs);
  const done = elapsed >= reveal.pile.length * reveal.flipMs;
  useEffect(() => {
    if (done) return undefined;
    const timer = setInterval(() => setElapsed(performance.now() - startedAt), 100);
    return () => clearInterval(timer);
  }, [done, startedAt]);
  const turned = (i) => elapsed >= i * reveal.flipMs + 500;

  return (
    <>
      <Panel bnTitle={`অধ্যায় ${bn(game.chapter)}`}>
        <ul className="pile">
          {reveal.pile.map((card, i) => (
            <li key={i} className={turned(i) ? 'flip turned' : 'flip'} aria-label={turned(i) ? card : 'face down'}>
              <Disc face="back" />
              <Disc face={card} />
            </li>
          ))}
        </ul>
        <div className="pile-result" role="status">
          {done ? (
            <>
              <p className={`verdict ${reveal.winner}`}>{SIDES[reveal.winner].en} wins chapter {game.chapter}</p>
              <p>{count(reveal.successes, 'success', 'successes')}, {count(reveal.betrayals, 'betrayal')}</p>
            </>
          ) : (
            <p>Turning over the cards</p>
          )}
        </div>
        {done && isHost(state) && (
          <button type="button" disabled={busy} onClick={() => run('host:continue', { phase: 'missionResult' })}>Continue</button>
        )}
      </Panel>
      <Players state={state} note={(id) => (game.team.includes(id) ? 'On the team' : null)} />
    </>
  );
}

export function Assassinate({ state }) {
  const { game } = state;
  const [target, setTarget] = useState(null);
  const [busy, run] = useAction();
  const name = useNames(state);
  if (game.my.role !== 'mirJafar') {
    return (
      <>
        <Panel bnTitle="মীর মদন কে?">
          <Disc face="back" className="waiting-disc" />
          <p role="status"><b>Waiting for Mir Jafar…</b></p>
          <p>The Nawab has won three chapters. If Mir Jafar can name Mir Madan now, the Company still wins.</p>
        </Panel>
        <Players state={state} />
      </>
    );
  }
  const suspects = (id) => id !== state.me && !game.my.eic.includes(id);
  return (
    <>
      <Panel bnTitle="মীর মদন কে?">
        <p>You are Mir Jafar, and this is your one guess. Name Mir Madan and the Company wins.</p>
        <button type="button" className="danger big" disabled={!target || busy} onClick={() => run('game:accuse', { id: target })}>
          {target ? `Name ${name(target)} as Mir Madan` : 'Choose a player'}
        </button>
      </Panel>
      <Players
        state={state}
        note={(id) => (id !== state.me && !suspects(id) ? 'With the Company' : null)}
        pick={{ chosen: target ? [target] : [], toggle: setTarget, can: suspects }}
      />
    </>
  );
}
