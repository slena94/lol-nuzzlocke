import { useMemo, useState } from 'react';
import { champInfo, useGame } from '../game.js';

const FILTERS = [
  ['all', 'Tous'],
  ['obtained', 'Obtenus'],
  ['killed', 'Tués'],
  ['unseen', 'Jamais vus'],
];

/**
 * Pokédex : tous les champions du jeu, avec ceux obtenus (starter ou capture) et ceux tués.
 * killed: { [championId]: { count, first? , runs? } } · obtained: { [championId]: { via, game?, runs? } }
 */
export default function Pokedex({ killed, obtained, scope = 'run' }) {
  const { dd } = useGame();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');

  const all = useMemo(
    () =>
      Object.keys(dd.champions)
        .map((id) => ({ id, info: champInfo(dd, id) }))
        .sort((a, b) => a.info.name.localeCompare(b.info.name, 'fr')),
    [dd],
  );
  const total = all.length;
  const nKilled = Object.keys(killed).length;
  const nObtained = Object.keys(obtained).length;
  const nCaptured = Object.values(obtained).filter((o) => o.via === 'capture').length;
  const seen = new Set([...Object.keys(killed), ...Object.keys(obtained)]);

  const shown = all.filter(({ id, info }) => {
    if (q && !info.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'obtained') return obtained[id];
    if (filter === 'killed') return killed[id];
    if (filter === 'unseen') return !seen.has(id);
    return true;
  });

  const tip = (id, info) => {
    const parts = [info.name];
    const o = obtained[id];
    const k = killed[id];
    if (o) parts.push(o.via === 'starter' ? 'Starter' : scope === 'run' ? `Capturé partie ${o.game}` : 'Capturé');
    if (k) parts.push(`Tué ${k.count} fois${scope === 'global' ? ` (${k.runs} run${k.runs > 1 ? 's' : ''})` : k.first ? `, d’abord à la partie ${k.first}` : ''}`);
    if (!o && !k) parts.push('Jamais rencontré');
    return parts.join(' · ');
  };

  return (
    <div className="dex">
      <div className="dex-counters">
        <DexBar label="Champions tués" value={nKilled} total={total} cls="killed" />
        <DexBar label="Champions obtenus" value={nObtained} total={total} cls="obtained" sub={`dont ${nCaptured} capturé${nCaptured > 1 ? 's' : ''}`} />
        <DexBar label="Vus au total" value={seen.size} total={total} cls="seen" />
      </div>
      <div className="dex-tools">
        <div className="seg-control dex-filter">
          {FILTERS.map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <input className="dex-search" placeholder="Rechercher un champion…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className="dex-grid">
        {shown.map(({ id, info }) => {
          const state = obtained[id] ? 'obtained' : killed[id] ? 'killed' : 'unseen';
          return (
            <li key={id} className={`dex-cell ${state}`} title={tip(id, info)}>
              <span className="dex-img">
                {info.img && !dd.offline ? <img src={info.img} alt="" loading="lazy" /> : <span className="champ-initials">{info.name.slice(0, 2)}</span>}
                {obtained[id] && <i className="dex-mark">{obtained[id].via === 'starter' ? '★' : '◎'}</i>}
                {killed[id] && <b className="dex-count">×{killed[id].count}</b>}
              </span>
              <span className="dex-name">{state === 'unseen' ? '???' : info.name}</span>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className="muted">Aucun champion ne correspond.</p>}
    </div>
  );
}

function DexBar({ label, value, total, cls, sub }) {
  return (
    <div className={`dex-bar ${cls}`}>
      <div className="dex-bar-top">
        <span>{label}</span>
        <strong>
          {value}
          <small> / {total}</small>
        </strong>
      </div>
      <div className="progress">
        <div className="progress-bar" style={{ width: `${(value / Math.max(1, total)) * 100}%` }} />
      </div>
      {sub && <small className="muted">{sub}</small>}
    </div>
  );
}
