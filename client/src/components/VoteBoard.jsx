/** Who voted for a team and who voted against it, by name. */
export default function VoteBoard({ state, proposal }) {
  const { order } = state.game;
  const name = new Map(state.players.map((p) => [p.id, p.name]));
  const sides = [
    ['yes', 'হ্যাঁ', 'Yes', order.filter((id) => proposal.votes[id])],
    ['no', 'না', 'No', order.filter((id) => !proposal.votes[id])],
  ];
  return (
    <div className="votes">
      {sides.map(([side, bn, en, ids]) => (
        <section key={side} className={`votes-${side}`}>
          <h4><span lang="bn">{bn}</span> {en} <b>{ids.length}</b></h4>
          {ids.length ? (
            <ul>
              {ids.map((id) => <li key={id}>{name.get(id)}{id === state.me && ' (you)'}</li>)}
            </ul>
          ) : (
            <p>Nobody</p>
          )}
        </section>
      ))}
    </div>
  );
}
