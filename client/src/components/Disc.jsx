// Round cards, after the ganjifa cards painted in Bishnupur, Bengal.
const PETAL = 'M0 0C10-7 9-20 0-28C-9-20-10-7 0 0Z';
const turns = (n, offset = 0) => Array.from({ length: n }, (_, i) => offset + (i * 360) / n);

function Lotus() {
  return (
    <>
      {turns(8, 22.5).map((a) => (
        <path key={a} d={PETAL} transform={`rotate(${a})`} className="disc-soft" />
      ))}
      {turns(8).map((a) => (
        <path key={a} d={PETAL} transform={`rotate(${a}) scale(.86)`} className="disc-ink" />
      ))}
      <circle r="5.5" className="disc-field" />
      <circle r="2.6" className="disc-ink" />
    </>
  );
}

function Dagger() {
  return (
    <g transform="rotate(38) translate(0 -1)" className="disc-ink">
      <path d="M0-31C6-20 6.5-7 4.5 7H-4.5C-6.5-7-6-20 0-31Z" />
      <path d="M-13 8C-9 5 9 5 13 8C9 12-9 12-13 8Z" />
      <path d="M-2.6 12H2.6L3.4 24H-3.4Z" />
      <circle cy="26.5" r="4.2" />
    </g>
  );
}

function Rosette() {
  return (
    <>
      {turns(12).map((a) => (
        <path key={a} d={PETAL} transform={`rotate(${a})`} className="disc-line" />
      ))}
      <circle r="9" className="disc-line" />
      <circle r="3" className="disc-ink" />
    </>
  );
}

const MOTIFS = { success: Lotus, betrayal: Dagger, back: Rosette, nawab: Rosette, eic: Rosette };

/** face: 'success' (lotus), 'betrayal' (dagger), 'back' (face down), or a loyalty card: 'nawab', 'eic'. */
export default function Disc({ face, className = '' }) {
  const Motif = MOTIFS[face];
  return (
    <svg viewBox="-50 -50 100 100" className={`disc disc-${face} ${className}`} aria-hidden="true">
      <circle r="49.5" className="disc-rim" />
      <circle r="46" className="disc-field" />
      {turns(28).map((a) => (
        <circle key={a} cy="-40.5" r="2.1" transform={`rotate(${a})`} className="disc-soft" />
      ))}
      <circle r="35.5" className="disc-line" />
      <Motif />
    </svg>
  );
}
