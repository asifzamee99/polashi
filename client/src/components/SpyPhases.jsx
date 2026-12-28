// The three steps of a Spy check. Everyone sees who is involved; only two see the cards.
import { useState } from 'react';
import { act } from '../net.js';
import { SIDES } from '../text.js';
import Disc from './Disc.jsx';
import { Panel, isHost, useAction, useNames } from './Phases.jsx';
import Players from './Players.jsx';

/** Lets the host get past someone who is offline. */
function SkipOffline({ state, id, children }) {
  const player = state.players.find((p) => p.id === id);
  if (!isHost(state) || player.online) return null;
  return <button type="button" onClick={() => act('host:skipSpy')}>{children(player.name)}</button>;
}

export function SpyChoose({ state }) {
  const { spy } = state.game;
  const name = useNames(state);
  const [target, setTarget] = useState(null);
  const [busy, run] = useAction();
  const mine = spy.holder === state.me;
  return (
    <>
      <Panel bnTitle="গুপ্তচর">
        {mine ? (
          <>
            <p>You are the Spy. Choose one player, and they must show you which side they are on. Only you will see it.</p>
            <button type="button" className="primary big" disabled={!target || busy} onClick={() => run('game:spyChoose', { id: target })}>
              {target ? `Check ${name(target)}` : 'Choose a player'}
            </button>
          </>
        ) : (
          <p role="status"><b className="brass">{name(spy.holder)}</b> is the Spy, and is choosing someone to check.</p>
        )}
        <SkipOffline state={state} id={spy.holder}>{(who) => `${who} is offline: skip this check`}</SkipOffline>
      </Panel>
      <Players
        state={state}
        note={(id) => (spy.spies.includes(id) && id !== spy.holder ? 'Was the Spy' : null)}
        pick={mine ? { chosen: target ? [target] : [], toggle: setTarget, can: (id) => !spy.spies.includes(id) } : null}
      />
    </>
  );
}

export function SpyReturn({ state }) {
  const { spy, my } = state.game;
  const name = useNames(state);
  const [busy, run] = useAction();
  const mine = spy.target === state.me;
  return (
    <>
      <Panel bnTitle="গুপ্তচর">
        {mine ? (
          <>
            <p>
              The Spy, <b className="brass">{name(spy.holder)}</b>, has given you the two loyalty cards. Give back the one
              that matches your side. Only the Spy will see it.
            </p>
            <div className="choice cards">
              {['nawab', 'eic'].map((side) => (
                <button
                  key={side}
                  type="button"
                  className={side === 'nawab' ? 'yes' : 'no'}
                  disabled={busy || my.faction !== side}
                  onClick={() => run('game:spyReturn', { card: side })}
                >
                  <Disc face={side} /><span lang="bn">{SIDES[side].bn}</span> {SIDES[side].en}
                </button>
              ))}
            </div>
            <p className="muted">You have to be truthful here. What you say aloud afterwards is up to you.</p>
          </>
        ) : (
          <p role="status">
            <b className="brass">{name(spy.holder)}</b> is checking <b>{name(spy.target)}</b>, who is giving back a loyalty card.
          </p>
        )}
        <SkipOffline state={state} id={spy.target}>{(who) => `${who} is offline: give back the card for them`}</SkipOffline>
      </Panel>
      <Players state={state} note={(id) => (id === spy.target ? 'Being checked' : null)} />
    </>
  );
}

export function SpyLook({ state }) {
  const { spy, my } = state.game;
  const name = useNames(state);
  const [busy, run] = useAction();
  const [open, setOpen] = useState(false);
  const mine = spy.holder === state.me;
  const seen = my.checks.at(-1);
  const next = spy.spies.length < 3 ? `${name(spy.target)} becomes the next Spy.` : 'That was the last check.';
  return (
    <>
      <Panel bnTitle="গুপ্তচর">
        {mine ? (
          <>
            <p>{name(spy.target)} gave you a card. Make sure nobody can see your screen.</p>
            <button type="button" className={open ? 'role-card loyalty open' : 'role-card loyalty'} aria-expanded={open} onClick={() => setOpen(!open)}>
              <Disc face={open ? seen.faction : 'back'} />
              {open && <span className={`verdict ${seen.faction}`}>{SIDES[seen.faction].on}</span>}
              <span className="role-card-hint">{open ? 'Tap to hide' : 'Tap to look'}</span>
            </button>
            <button type="button" className="primary big" disabled={busy} onClick={() => run('game:spyDone')}>
              Carry on
            </button>
            <p className="muted">You can say anything you like about it, true or not. You will find it again under your card.</p>
          </>
        ) : (
          <p role="status"><b className="brass">{name(spy.holder)}</b> is looking at the card from <b>{name(spy.target)}</b>.</p>
        )}
        <p className="muted">{next}</p>
      </Panel>
      <Players state={state} note={(id) => (id === spy.target ? 'Was checked' : null)} />
    </>
  );
}
