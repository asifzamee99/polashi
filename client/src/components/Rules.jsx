import { CHARACTERS, POWERS } from '../text.js';

export default function Rules() {
  return (
    <div className="prose">
      <p>
        Most players are loyal to the <b className="nawab">Nawab</b>. A few secretly work for the{' '}
        <b className="eic">East India Company</b>. The game runs for up to five chapters, and the first
        side to win three is ahead.
      </p>
      <h3>Each chapter</h3>
      <ol>
        <li>The <b className="brass">Senapati</b> picks a team of the size shown at the top.</li>
        <li>Everyone votes on the team at once. More yes than no sends it. A tie rejects it, and the next player becomes Senapati.</li>
        <li>Each team member secretly plays Success or Betrayal. Only the Company can play Betrayal.</li>
        <li>The cards are shuffled and turned over. One Betrayal gives the chapter to the Company. In chapter 4 with seven or more players, it takes two.</li>
      </ol>
      <p>If five teams are rejected in one chapter, the Company wins the whole game.</p>
      <h3>Always in the game</h3>
      <p><b className="nawab">Mir Madan</b> is on the Nawab's side and knows who the Company's people are.</p>
      <p>
        <b className="eic">Mir Jafar</b> is with the Company. If the Nawab wins three chapters, he names
        the player he thinks is Mir Madan. If he is right, the Company steals the win.
      </p>
      <h3>Special characters</h3>
      <p>The host can switch these on in the lobby.</p>
      {POWERS.map((id) => (
        <p key={id}><b className={CHARACTERS[id].side}>{CHARACTERS[id].en}</b>: {CHARACTERS[id].power}</p>
      ))}
      <p>With everyone else, the character on your card is just your name in the story.</p>
      <h3>The Spy variant</h3>
      <p>
        The player to the right of the first Senapati starts as the <b lang="bn">গুপ্তচর</b>, the Spy, and holds two
        loyalty cards. After chapters 2, 3 and 4 the Spy gives them to another player, who must secretly give back
        the one that matches their side. Only the Spy sees it, and may lie about it. The player who was checked is
        the next Spy. Nobody who has been the Spy can be checked, and there are three Spies at most.
      </p>
    </div>
  );
}
