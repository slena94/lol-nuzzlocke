import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { STATUS, champInfo, fmtDate, useGame } from '../game.js';
import Grade from '../components/Grade.jsx';
import ChampIcon from '../components/ChampIcon.jsx';

const SCOPES = [
  ['me', 'Mes runs'],
  ['global', 'Tous les joueurs'],
];
const BOARDS = [
  ['seen', 'Pokémon découverts', '👁'],
  ['captured', 'Pokémon capturés', '◎'],
  ['note', 'Note du run', '★'],
  ['levels', 'Niveau des Pokémon', '⬆'],
];
const CHAMP_STATUS = { team: ['Dans l’équipe', 'tag-team'], dead: ['Mort', 'tag-dead'], released: ['Relâché', 'tag-released'] };
const MEDALS = ['🥇', '🥈', '🥉'];

/** Top 10 des runs (trois critères) et des champions au plus haut niveau : les miens ou ceux de tous les joueurs. */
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
          ? 'Les 10 meilleurs runs de tous les joueurs du site, identifiés par le nom de dresseur (compte LoL utilisé pour le run). Les runs en mode simulation ne comptent pas.'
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
      {rows?.length > 0 && board === 'levels' && <ChampionTable rows={rows} global={global} onOpen={(id) => nav(`/run/${id}`)} />}
      {rows?.length > 0 && board !== 'levels' && (
        <div className="table-wrap">
          <table className="stats-table lb-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Nom dresseur</th>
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

/** Classement des champions au plus haut niveau. */
function ChampionTable({ rows, global, onOpen }) {
  const { dd } = useGame();
  return (
    <div className="table-wrap">
      <table className="stats-table lb-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Pokémon</th>
            <th>Nom dresseur</th>
            <th className="hl">Niveau</th>
            <th>V / D</th>
            <th>Statut</th>
            <th>Run</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const name = champInfo(dd, r.championId).name;
            const [statusLabel, statusCls] = CHAMP_STATUS[r.championStatus] ?? ['', ''];
            return (
              <tr
                key={`${r.position}-${r.riotId}-${r.championId}`}
                className={`${r.mine && global ? 'mine' : ''} ${r.runId ? 'clickable' : ''} pos-${r.position}`}
                onClick={() => r.runId && onOpen(r.runId)}
                title={r.runId ? 'Ouvrir ce run' : undefined}
              >
                <td className="lb-pos">{MEDALS[r.position - 1] ?? r.position}</td>
                <td>
                  <div className="lb-champ">
                    <ChampIcon id={r.championId} size={34} dead={r.championStatus === 'dead'} />
                    <span>
                      <b>{r.nickname || name}</b>
                      {r.nickname && <small>{name}</small>}
                    </span>
                  </div>
                </td>
                <td className="lb-player">
                  {r.player}
                  <span className="tagline">#{r.riotId.split('#')[1]}</span>
                  {r.mine && global && <span className="you">vous</span>}
                  {r.simulation && <span className="pill lb-pill">Simulation</span>}
                </td>
                <td className="hl">
                  Niv. {r.level}
                  {r.herb && <span title="Herbe rappel en réserve"> 🌿</span>}
                </td>
                <td>
                  {r.wins} / {r.losses}
                </td>
                <td>
                  <span className={`tag ${statusCls}`}>{statusLabel}</span>
                </td>
                <td className="muted">
                  {r.rank} · {STATUS[r.status]?.label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
