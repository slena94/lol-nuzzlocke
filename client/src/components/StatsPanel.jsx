import ChampIcon from './ChampIcon.jsx';
import Grade from './Grade.jsx';
import { letterOf } from '../grades.js';
import { champInfo, displayName, fmtDuration, kda, pct, useGame } from '../game.js';

const STATUS_LABEL = { team: 'Équipe', dead: 'Mort', released: 'Relâché' };

export default function StatsPanel({ run }) {
  const { dd } = useGame();
  const counted = run.matches.filter((m) => m.counted);
  const wins = counted.filter((m) => m.win).length;
  const tot = run.champions.reduce(
    (a, c) => {
      for (const k of Object.keys(a)) a[k] += c.stats[k];
      return a;
    },
    { kills: 0, deaths: 0, assists: 0, damage: 0, cs: 0, gold: 0, timePlayed: 0, games: 0 },
  );
  const rows = [...run.champions].sort((a, b) => b.stats.games - a.stats.games);

  return (
    <div className="stats">
      <div className="kpis">
        <Kpi label="Parties comptées" value={counted.length} />
        <Kpi label="Victoires" value={`${wins} (${pct(wins, counted.length)} %)`} />
        <Kpi label="KDA global" value={counted.length ? kda(tot) : '—'} />
        <Kpi label="Champions capturés" value={run.champions.filter((c) => c.acquired.type === 'capture').length} />
        <Kpi label="Morts" value={run.champions.filter((c) => c.status === 'dead').length} />
        <Kpi label="Temps de jeu" value={`${Math.round(tot.timePlayed / 60)} min`} />
        <Kpi label="Meilleure série" value={`${run.counters?.bestWinStreak ?? 0} V`} />
        <Kpi label="Kills au total" value={run.counters?.totalKills ?? tot.kills} />
        <Kpi label="Herbes utilisées" value={run.counters?.herbSaves ?? 0} />
        <Kpi label="Note moyenne" value={run.derived?.note?.avgGame != null ? `${run.derived.note.avgGameLetter} (${run.derived.note.avgGame})` : '—'} />
      </div>
      <div className="table-wrap">
        <table className="stats-table">
          <thead>
            <tr>
              <th>Champion</th>
              <th>Statut</th>
              <th>Niv.</th>
              <th>Note moy.</th>
              <th>Parties</th>
              <th>V / D</th>
              <th>% V</th>
              <th>K / D / A</th>
              <th>KDA</th>
              <th>Dégâts / partie</th>
              <th>CS / min</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const s = c.stats;
              return (
                <tr key={c.uid} className={c.status}>
                  <td className="tc-champ">
                    <ChampIcon id={c.championId} size={30} dead={c.status === 'dead'} />
                    <span>
                      {displayName(dd, c)}
                      {c.nickname && <small> {champInfo(dd, c.championId).name}</small>}
                    </span>
                  </td>
                  <td>
                    <span className={`tag tag-${c.status}`}>{STATUS_LABEL[c.status]}</span>
                  </td>
                  <td>
                    {c.level}
                    {c.herb ? ' 🌿' : ''}
                  </td>
                  <td>{s.games ? <Grade letter={letterOf(s.scoreSum / s.games)} score={Math.round(s.scoreSum / s.games)} size="sm" /> : '—'}</td>
                  <td>{s.games}</td>
                  <td>
                    {s.wins} / {s.losses}
                  </td>
                  <td>{s.games ? `${pct(s.wins, s.games)} %` : '—'}</td>
                  <td>
                    {s.kills} / {s.deaths} / {s.assists}
                  </td>
                  <td>{s.games ? kda(s) : '—'}</td>
                  <td>{s.games ? Math.round(s.damage / s.games).toLocaleString('fr-FR') : '—'}</td>
                  <td>{s.timePlayed ? (s.cs / (s.timePlayed / 60)).toFixed(1) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {tot.timePlayed > 0 && <p className="muted small">Durée moyenne d'une partie : {fmtDuration(Math.round(tot.timePlayed / Math.max(1, tot.games)))}</p>}
    </div>
  );
}

const Kpi = ({ label, value }) => (
  <div className="kpi">
    <span>{label}</span>
    <strong>{value}</strong>
  </div>
);
