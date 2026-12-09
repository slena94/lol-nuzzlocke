import Grade from './Grade.jsx';

const PARTS = [
  ['rank', 'Rang atteint', 40],
  ['quality', 'Qualité des parties', 25],
  ['badges', 'Badges', 20],
  ['winrate', 'Taux de victoire', 15],
];

/** Note du run (provisoire en cours de run, finale à la fin) avec le détail des composantes. */
export default function RunNote({ run, final }) {
  const note = run.derived?.note;
  if (!note) return null;
  return (
    <div className="run-note">
      <div className="run-note-main">
        <Grade letter={note.letter} size="xl" />
        <div>
          <span className="muted small">{final ? 'Note finale du run' : 'Note provisoire du run'}</span>
          <strong className="run-note-score">{note.score}/100</strong>
          {note.avgGame != null && (
            <span className="muted small">
              Moyenne des parties : <Grade letter={note.avgGameLetter} size="sm" /> {note.avgGame}/100
            </span>
          )}
        </div>
      </div>
      <ul className="run-note-parts">
        {PARTS.map(([k, label, max]) => (
          <li key={k}>
            <span>{label}</span>
            <div className="progress">
              <div className="progress-bar" style={{ width: `${(note.parts[k] / max) * 100}%` }} />
            </div>
            <b>
              {note.parts[k]}/{max}
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}
