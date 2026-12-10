import { useState } from 'react';
import ChampIcon from './ChampIcon.jsx';
import Grade from './Grade.jsx';
import { badgeById, champInfo, displayName, fmtDateTime, fmtDuration, QUEUES, rankLabel, rankOf, useGame } from '../game.js';

const CAPTURE_TEXT = {
  added: 'a rejoint l’équipe',
  replaced: 'a rejoint l’équipe (remplacement)',
  declined: 'a été laissé partir',
  pending: 'roulette en attente',
};

export default function MatchLog({ run }) {
  const { dd, rules, config } = useGame();
  const [showAll, setShowAll] = useState(false);
  const byUid = Object.fromEntries(run.champions.map((c) => [c.uid, c]));
  const list = [...run.matches].reverse().filter((m) => showAll || m.counted || m.kind === 'disobey' || m.kind === 'rest');
  const hidden = run.matches.filter((m) => m.kind === 'ignored').length;

  if (!run.matches.length) return <p className="muted">Aucune partie pour l’instant. Jouez une partie puis synchronisez.</p>;

  return (
    <div className="log">
      {hidden > 0 && (
        <label className="toggle">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Afficher les parties ignorées
          ({hidden})
        </label>
      )}
      <ol className="log-list">
        {list.map((m) => {
          const champ = m.champUid ? byUid[m.champUid] : null;
          const name = champ ? displayName(dd, champ) : champInfo(dd, m.championId).name;
          return (
            <li key={m.matchId} className={`log-item ${m.counted ? (m.win ? 'win' : 'loss') : 'uncounted'}`}>
              <div className="log-num">{m.counted ? `#${m.gameNumber}` : '—'}</div>
              <ChampIcon id={m.championId} size={40} />
              {m.counted && m.grade && <Grade letter={m.grade} score={m.score} />}
              <div className="log-main">
                <div className="log-title">
                  <strong>{name}</strong>
                  {m.counted ? (
                    <span className={`res ${m.win ? 'win' : 'loss'}`}>{m.win ? 'Victoire' : 'Défaite'}</span>
                  ) : (
                    <span className="res neutral">{m.reason}</span>
                  )}
                  {m.capture && <span className="cap-tag">Capture</span>}
                </div>
                <div className="log-sub">
                  {m.kills}/{m.deaths}/{m.assists} · {QUEUES[m.queueId] ?? `File ${m.queueId}`} · {fmtDuration(m.duration)} ·{' '}
                  {fmtDateTime(m.date)}
                </div>
                {m.counted && (
                  <div className="log-effects">
                    {m.stageCleared && (
                      <span className={`fx good ${rankOf(m.stage, rules.tiers).tier !== rankOf(m.stage + 1, rules.tiers).tier ? 'promo' : ''}`}>
                        {rankOf(m.stage, rules.tiers).tier !== rankOf(m.stage + 1, rules.tiers).tier ? '▲ Promotion : ' : '▲ '}
                        {rankLabel(m.stage + 1, rules.tiers)}
                      </span>
                    )}
                    {m.levelUp && (
                      <span className="fx lvlup">
                        Niv. {m.levelUp.from} → {m.levelUp.to}
                      </span>
                    )}
                    {m.herbGained && <span className="fx herb-fx">🌿 Herbe rappel obtenue</span>}
                    {m.herbUsed && <span className="fx herb-fx">🌿 Sauvé par l’Herbe rappel</span>}
                    {m.championDied && <span className="fx bad">✝ {name} est mort</span>}
                    {m.neglectReleased?.map((uid) => (
                      <span key={uid} className="fx bad">
                        {byUid[uid] ? displayName(dd, byUid[uid]) : 'Un champion'} libéré par négligence
                      </span>
                    ))}
                    {m.newInDex?.length > 0 && (
                      <span className="fx dexnew" title={m.newInDex.map((id) => champInfo(dd, id).name).join(', ')}>
                        📖 +{m.newInDex.length} au Pokédex
                      </span>
                    )}
                    {m.badges?.map((id) => {
                      const b = badgeById(config, id);
                      return b ? (
                        <span key={id} className="fx badge-fx" title={b.desc}>
                          {b.icon} {b.name} +{b.points}
                        </span>
                      ) : null;
                    })}
                    {m.capture?.outcome === 'defeat' && <span className="fx">Game de capture perdue : pas de capture</span>}
                    {m.capture && m.capture.outcome === 'none' && (
                      <span className="fx">{m.capture.killed?.length ? 'Aucun nouveau champion capturable' : 'Aucun kill, pas de capture'}</span>
                    )}
                    {m.capture?.result && (
                      <span className="fx cap">
                        <ChampIcon id={m.capture.result} size={18} /> {champInfo(dd, m.capture.result).name} {CAPTURE_TEXT[m.capture.outcome]}
                        {m.capture.candidates.length > 1 && ` (roulette sur ${m.capture.candidates.length})`}
                      </span>
                    )}
                    {m.capture?.outcome === 'pending' && <span className="fx cap">Roulette en attente</span>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
