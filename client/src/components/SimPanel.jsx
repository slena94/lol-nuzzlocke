import { useState } from 'react';
import { displayName, useGame } from '../game.js';

/** Panneau du mode simulation : génère une fausse partie. */
export default function SimPanel({ run, onSimulate, busy }) {
  const { dd } = useGame();
  const team = run.champions.filter((c) => c.status === 'team');
  const [champ, setChamp] = useState('');
  const [kills, setKills] = useState(3);
  const selected = champ || team[0]?.championId;
  const owned = new Set(run.champions.map((c) => c.championId));
  const outsider = Object.keys(dd.champions).find((k) => !owned.has(k));

  return (
    <div className="sim-panel">
      <div className="sim-head">
        <strong>Simulation</strong>
        <span className="muted small">Ce run n’utilise pas l’API Riot : générez des parties pour tester.</span>
      </div>
      <div className="sim-row">
        <label>
          Champion joué
          <select value={selected} onChange={(e) => setChamp(e.target.value)}>
            {team.map((c) => (
              <option key={c.uid} value={c.championId}>
                {displayName(dd, c)} (obéissance {c.obedience})
              </option>
            ))}
            {outsider && <option value={outsider}>Hors équipe (partie de repos)</option>}
          </select>
        </label>
        <label>
          Kills : {kills}
          <input type="range" min="0" max="10" value={kills} onChange={(e) => setKills(+e.target.value)} />
        </label>
        <div className="sim-btns">
          <button className="btn btn-win" disabled={busy} onClick={() => onSimulate({ championId: selected, win: true, kills })}>
            Victoire
          </button>
          <button className="btn btn-loss" disabled={busy} onClick={() => onSimulate({ championId: selected, win: false, kills })}>
            Défaite
          </button>
        </div>
      </div>
    </div>
  );
}
