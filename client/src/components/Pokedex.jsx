import { useMemo, useState } from 'react';
import { champInfo, useGame } from '../game.js';

// Du plus fort au plus faible : un champion de l'équipe est aussi « obtenu », « vu », etc.
const STATES = {
  team: { label: 'Dans l’équipe', short: 'Équipe' },
  obtained: { label: 'Capturé / starter', short: 'Obtenus' },
  killed: { label: 'Tué', short: 'Tués' },
  seen: { label: 'Vu en partie', short: 'Vus' },
  unseen: { label: 'Jamais rencontré', short: 'Jamais vus' },
};

/**
 * Pokédex : tous les champions du jeu.
 * seen / killed : { [championId]: { count, first?, runs? } } · obtained : { [championId]: { via, game?, runs? } }
 * team : liste des championId actuellement dans l'équipe (Pokédex d'un run uniquement).
 */
export default function Pokedex({ seen = {}, killed, obtained, team = [], scope = 'run' }) {
  const { dd } = useGame();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const inTeam = useMemo(() => new Set(team.map(String)), [team]);

  const all = useMemo(
    () =>
      Object.keys(dd.champions)
        .map((id) => ({ id, info: champInfo(dd, id) }))
        .sort((a, b) => a.info.name.localeCompare(b.info.name, 'fr')),
    [dd],
  );

  const stateOf = (id) => (inTeam.has(id) ? 'team' : obtained[id] ? 'obtained' : killed[id] ? 'killed' : seen[id] ? 'seen' : 'unseen');
  const total = all.length;
  const anySeen = new Set([...Object.keys(seen), ...Object.keys(killed), ...Object.keys(obtained)]);
  const nCaptured = Object.values(obtained).filter((o) => o.via === 'capture').length;

  const filters = [['all', 'Tous'], ...(scope === 'run' ? [['team', 'Équipe']] : []), ['obtained', 'Obtenus'], ['killed', 'Tués'], ['seen', 'Vus']];
  const match = (id) => {
    if (filter === 'all') return true;
    if (filter === 'team') return inTeam.has(id);
    if (filter === 'obtained') return !!obtained[id];
    if (filter === 'killed') return !!killed[id];
    return anySeen.has(id); // 'seen'
  };
  const shown = all.filter(({ id, info }) => (!q || info.name.toLowerCase().includes(q.toLowerCase())) && match(id));

  const tip = (id, info) => {
    const parts = [info.name];
    if (inTeam.has(id)) parts.push('Dans l’équipe');
    const o = obtained[id];
    if (o) parts.push(o.via === 'starter' ? 'Starter' : scope === 'run' ? `Capturé partie ${o.game}` : `Capturé (${o.runs} run${o.runs > 1 ? 's' : ''})`);
    const k = killed[id];
    if (k) parts.push(`Tué ${k.count} fois${scope === 'global' ? ` (${k.runs} run${k.runs > 1 ? 's' : ''})` : k.first ? `, d’abord à la partie ${k.first}` : ''}`);
    const v = seen[id];
    if (v) parts.push(`Croisé dans ${v.count} partie${v.count > 1 ? 's' : ''}`);
    if (!anySeen.has(id)) parts.push('Jamais rencontré');
    return parts.join(' · ');
  };

  return (
    <div className="dex">
      <div className="dex-counters">
        <DexBar label="Champions vus" value={anySeen.size} total={total} cls="seen" />
        <DexBar label="Champions tués" value={Object.keys(killed).length} total={total} cls="killed" />
        <DexBar label="Champions obtenus" value={Object.keys(obtained).length} total={total} cls="obtained" sub={`dont ${nCaptured} capturé${nCaptured > 1 ? 's' : ''}`} />
      </div>
      <div className="dex-tools">
        <div className="seg-control dex-filter" style={{ gridTemplateColumns: `repeat(${filters.length}, auto)` }}>
          {filters.map(([k, label]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <input className="dex-search" placeholder="Rechercher un champion…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul className="dex-legend">
        {Object.entries(STATES)
          .filter(([k]) => k !== 'unseen' && (scope === 'run' || k !== 'team'))
          .map(([k, s]) => (
            <li key={k} className={`dex-cell ${k}`}>
              <span className="dex-swatch" /> {s.label}
            </li>
          ))}
      </ul>
      <ul className="dex-grid">
        {shown.map(({ id, info }) => {
          const state = stateOf(id);
          return (
            <li key={id} className={`dex-cell ${state}`} title={tip(id, info)}>
              <span className="dex-img">
                <Thumb src={info.img} name={info.name} />
                {state === 'team' && <i className="dex-mark team">♥</i>}
                {state !== 'team' && obtained[id] && <i className="dex-mark">{obtained[id].via === 'starter' ? '★' : '◎'}</i>}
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

/** Miniature avec repli sur les initiales si l'image ne charge pas. */
function Thumb({ src, name }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="champ-initials">{name.slice(0, 2)}</span>;
  return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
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
