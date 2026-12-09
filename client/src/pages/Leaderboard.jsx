import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { STATUS, fmtDate } from '../game.js';
import Grade from '../components/Grade.jsx';

const SCOPES = [
  ['me', 'Mes runs'],
  ['global', 'Tous les joueurs'],
];
const BOARDS = [
  ['seen', 'Champions découverts', '👁'],
  ['captured', 'Champions capturés', '◎'],
  ['note', 'Note du run', '★'],
];
const MEDALS = ['🥇', '🥈', '🥉'];

/** Top 10 des runs : les miens ou ceux de tous les joueurs, selon trois critères. */
export default function Leaderboard() {
  const nav = useNavigate();
  const [scope, setScope] = useState(() => (location.hash === '#global' ? 'global' : 'me'));
  const [board, setBoard] = useState('seen');
  const [data, setData] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    if (data[scope]) return;
    api
      .leaderboard(scope)
      .then((d) => setData((prev) => ({ ...prev, [scope]: d })))
      .catch((e) => setError(e.message));
  }, [scope]);

  const rows = data[scope]?.boards[board];
  const global = scope === 'global';

  return (
    <div className="leaderboard">
      <Link to="/" className="back">
        ← Historique
      </Link>
      <h1>Classements</h1>
      <p className="muted">
        {global
          ? 'Les 10 meilleurs runs de tous les joueurs du site, identifiés par le compte LoL utilisé. Les runs en mode simulation ne comptent pas.'
          : 'Vos 10 meilleurs runs, en cours ou terminés.'}{' '}
        À égalité, la note du run départage, puis le rang atteint.
      </p>

      <div className="lb-controls">
        <div className="seg-control">
          {SCOPES.map(([k, label]) => (
            <button key={k} className={scope === k ? 'on' : ''} onClick={() => setScope(k)}>
              {label}
            </button>
          ))}
        </div>
        <nav className="tabs lb-tabs">
          {BOARDS.map(([k, label, icon]) => (
            <button key={k} className={board === k ? 'active' : ''} onClick={() => setBoard(k)}>
              {icon} {label}
            </button>
          ))}
        </nav>
      </div>

      {error && <div className="alert">{error}</div>}
      {!rows && !error && <div className="loading">Chargement du classement…</div>}
      {rows && rows.length === 0 && (
        <p className="muted">
          {global ? 'Aucun run classé pour l’instant.' : 'Aucun run classé pour l’instant : jouez au moins une partie comptée dans un run.'}
        </p>
      )}
      {rows?.length > 0 && (
        <div className="table-wrap">
          <table className="stats-table lb-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Compte LoL</th>
                <th>Statut</th>
                <th>Rang atteint</th>
                <th>Parties</th>
                <th className={board === 'seen' ? 'hl' : ''}>Découverts</th>
                <th className={board === 'captured' ? 'hl' : ''}>Capturés</th>
                <th className={board === 'note' ? 'hl' : ''}>Note</th>
                {!global && <th>Début</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={`${r.position}-${r.riotId}-${r.startedAt}`}
                  className={`${r.mine && global ? 'mine' : ''} ${r.runId ? 'clickable' : ''} pos-${r.position}`}
                  onClick={() => r.runId && nav(`/run/${r.runId}`)}
                  title={r.runId ? 'Ouvrir ce run' : undefined}
                >
                  <td className="lb-pos">{MEDALS[r.position - 1] ?? r.position}</td>
                  <td className="lb-player">
                    {r.player}
                    <span className="tagline">#{r.riotId.split('#')[1]}</span>
                    {r.mine && global && <span className="you">vous</span>}
                    {r.simulation && <span className="pill lb-pill">Simulation</span>}
                  </td>
                  <td>
                    <span className={`status ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label}</span>
                  </td>
                  <td>{r.rank}</td>
                  <td>{r.gamesPlayed}</td>
                  <td className={board === 'seen' ? 'hl' : ''}>{r.seen}</td>
                  <td className={board === 'captured' ? 'hl' : ''}>{r.captured}</td>
                  <td className={board === 'note' ? 'hl' : ''}>
                    <Grade letter={r.note.letter} size="sm" /> {r.note.score}
                  </td>
                  {!global && <td>{fmtDate(r.startedAt)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
