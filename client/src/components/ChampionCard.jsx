import ChampIcon from './ChampIcon.jsx';
import Obedience from './Obedience.jsx';
import NameEditor from './NameEditor.jsx';
import Grade from './Grade.jsx';
import { champInfo, kda, rankLabel, useGame } from '../game.js';
import { letterOf } from '../grades.js';

const RELEASE_REASON = { neglect: 'négligé trop longtemps', replaced: 'remplacé par une capture' };

export default function ChampionCard({ champ, onRename, readOnly, highlight }) {
  const { dd, rules } = useGame();
  const info = champInfo(dd, champ.championId);
  const s = champ.stats;
  const dead = champ.status === 'dead';
  const inTeam = champ.status === 'team';
  const origin = champ.acquired.type === 'starter' ? 'Starter' : `Capturé partie ${champ.acquired.game}`;
  const avg = s.games ? Math.round(s.scoreSum / s.games) : null;
  const nextHerb = Math.ceil((champ.level + 1) / rules.herbEvery) * rules.herbEvery;
  const neglectPct = (champ.neglect / rules.neglectLimit) * 100;

  return (
    <article className={`champ-card ${dead ? 'dead' : ''} ${champ.status === 'released' ? 'released' : ''} ${highlight ? 'highlight' : ''}`}>
      <div className="champ-card-top">
        <div className="portrait">
          <ChampIcon id={champ.championId} size={64} dead={dead} />
          <span className="lvl" title="Niveau : +1 par victoire">
            {champ.level}
          </span>
          {champ.herb && (
            <span className="herb" title="Herbe rappel : survivra à sa prochaine défaite">
              🌿
            </span>
          )}
        </div>
        <div className="champ-card-names">
          <NameEditor value={champ.nickname} placeholder={info.name} disabled={readOnly} onSave={(n) => onRename?.(champ.uid, n)} />
          <div className="champ-sub">{[champ.nickname ? info.name : null, `Niv. ${champ.level}`, info.tags[0]].filter(Boolean).join(' · ')}</div>
          <div className={`origin ${champ.acquired.type}`}>{origin}</div>
        </div>
        {avg != null && <Grade letter={letterOf(avg)} score={avg} title={`Note moyenne : ${avg}/100`} />}
      </div>

      {inTeam && (
        <>
          <Obedience value={champ.obedience} max={rules.maxObedience} />
          <div className={`neglect ${champ.neglect >= rules.neglectLimit - 3 ? 'warn' : ''}`} title="Parties consécutives sans jouer ce champion">
            <span>Négligence</span>
            <div className="neglect-bar">
              <div style={{ width: `${neglectPct}%` }} />
            </div>
            <b>
              {champ.neglect}/{rules.neglectLimit}
            </b>
          </div>
          <div className="herb-line muted small">
            {champ.herb ? '🌿 Herbe rappel en réserve' : `Prochaine Herbe rappel au niveau ${nextHerb}`}
          </div>
        </>
      )}
      {dead && (
        <div className="epitaph">
          ✝ Tombé à la partie {champ.died.game} · {rankLabel(champ.died.stage, rules.tiers)}
          {champ.died.level ? ` · niv. ${champ.died.level}` : ''}
        </div>
      )}
      {champ.status === 'released' && (
        <div className="epitaph">
          Relâché à la partie {champ.released.game}
          {RELEASE_REASON[champ.released.reason] ? ` (${RELEASE_REASON[champ.released.reason]})` : ''}
        </div>
      )}
      <dl className="mini-stats">
        <div>
          <dt>Parties</dt>
          <dd>{s.games}</dd>
        </div>
        <div>
          <dt>V / D</dt>
          <dd>
            {s.wins} / {s.losses}
          </dd>
        </div>
        <div>
          <dt>KDA</dt>
          <dd>{s.games ? kda(s) : '—'}</dd>
        </div>
      </dl>
    </article>
  );
}
