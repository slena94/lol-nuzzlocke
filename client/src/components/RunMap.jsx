import { champInfo, isCaptureStep, nextCaptureStep, rankLabel, rankOf, useGame } from '../game.js';

const W = 1000;
const H = 300;

function points(n) {
  return Array.from({ length: n }, (_, i) => ({
    x: 55 + i * ((W - 110) / (n - 1)),
    y: 150 + Math.sin(i * 0.95 + 0.4) * 78,
  }));
}

function smoothPath(pts) {
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    const mx = (p.x + q.x) / 2;
    d += ` C ${mx} ${p.y}, ${mx} ${q.y}, ${q.x} ${q.y}`;
  }
  return d;
}

export default function RunMap({ run, leader }) {
  const { dd, rules } = useGame();
  const tiers = rules.tiers;
  const rank = rankOf(run.stage, tiers);
  const pts = points(tiers.length + 1); // départ + paliers
  const cur = rank.tier + 1; // nœud du palier en cours
  const path = smoothPath(pts);
  const donePath = smoothPath(pts.slice(0, cur + 1));
  const leaderInfo = leader ? champInfo(dd, leader.championId) : null;
  const leaderImg = leaderInfo?.img ?? null;
  const finished = run.status !== 'active';

  return (
    <div className="map-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="run-map" role="img" aria-label={`Rang ${rankLabel(run.stage, tiers)}`}>
        <defs>
          <linearGradient id="gold" x1="0" x2="1">
            <stop offset="0" stopColor="#785a28" />
            <stop offset="1" stopColor="#f0e6d2" />
          </linearGradient>
          <radialGradient id="glow">
            <stop offset="0" stopColor="#0ac8b9" stopOpacity=".55" />
            <stop offset="1" stopColor="#0ac8b9" stopOpacity="0" />
          </radialGradient>
          <clipPath id="leaderClip">
            <circle r="26" />
          </clipPath>
        </defs>

        <path d={path} className="map-road" />
        <path d={donePath} className="map-road-done" />

        {pts.map((p, i) => {
          const isStart = i === 0;
          const tier = tiers[i - 1];
          const cleared = !isStart && i < cur;
          const current = i === cur;
          const last = i === tiers.length;
          const labelUp = i % 2 === 0;
          return (
            <g key={i} transform={`translate(${p.x} ${p.y})`} className={`map-node ${cleared ? 'cleared' : ''} ${current ? 'target' : ''}`}>
              {current && !finished && <circle r="36" fill="url(#glow)" className="pulse" />}
              {last ? (
                <polygon points="0,-22 19,-11 19,11 0,22 -19,11 -19,-11" className="node-shape nexus" />
              ) : (
                <circle r={isStart ? 10 : 15} className="node-shape" />
              )}
              {!isStart && !current && (
                <text className="node-num" y="5">
                  {cleared ? '✓' : last ? '∞' : i}
                </text>
              )}
              <text className="node-label" y={labelUp ? -42 : 50}>
                {isStart ? 'Départ' : current ? rankLabel(run.stage, tiers) : tier.name}
              </text>
              {current && rank.sizeOfTier && (
                <g transform={`translate(0 ${labelUp ? 46 : -46})`} className="div-pips">
                  {Array.from({ length: rank.sizeOfTier }, (_, k) => (
                    <rect
                      key={k}
                      x={(k - rank.sizeOfTier / 2) * 14 + 2}
                      y="-5"
                      width="10"
                      height="10"
                      transform={`rotate(45 ${(k - rank.sizeOfTier / 2) * 14 + 7} 0)`}
                      className={k < rank.doneInTier ? 'pip-done' : 'pip-todo'}
                    />
                  ))}
                </g>
              )}
              {current && leaderInfo && (
                <g transform="translate(0 -2)" className="leader">
                  <circle r="29" className={`leader-ring ${finished ? 'ended' : ''}`} />
                  {leaderImg ? (
                    <image href={leaderImg} x="-26" y="-26" width="52" height="52" clipPath="url(#leaderClip)" />
                  ) : (
                    <text className="node-num" y="6">
                      {leaderInfo.name.slice(0, 2)}
                    </text>
                  )}
                </g>
              )}
              {current && finished && (
                <text className="end-flag" x="30" y="-24">
                  {run.status === 'lost' ? '✝' : run.status === 'won' ? '👑' : '⚑'}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <GameTrack run={run} />
    </div>
  );
}

function GameTrack({ run }) {
  const { rules } = useGame();
  const tiers = rules.tiers;
  const active = run.status === 'active';
  const step = run.stage + 1; // étape en cours = prochaine division à gagner
  const nextCap = nextCaptureStep(step, rules);
  // Défaites consécutives sur l'étape en cours (depuis la dernière victoire)
  let tries = 0;
  for (const m of [...run.matches].reverse()) {
    if (!m.counted) continue;
    if (m.win) break;
    tries++;
  }
  const from = Math.max(1, step - 4);
  const to = active ? step + 9 : run.stage;
  const steps = Array.from({ length: Math.max(0, to - from + 1) }, (_, k) => from + k);
  const toCap = nextCap - step;

  return (
    <div className="track">
      <div className="track-info">
        {active ? (
          <>
            <strong>
              Étape {step} · {rankLabel(run.stage, tiers)}
            </strong>
            {isCaptureStep(step, rules) ? (
              <span className="cap-tag">Game de capture</span>
            ) : (
              <span className="muted">
                Prochaine capture à l’étape {nextCap} ({rankLabel(nextCap - 1, tiers)}), dans {toCap} victoire{toCap > 1 ? 's' : ''}
              </span>
            )}
            {tries > 0 && (
              <span className="muted small">
                {tries} défaite{tries > 1 ? 's' : ''} sur cette étape
              </span>
            )}
          </>
        ) : (
          <strong>
            {run.stage} étape{run.stage > 1 ? 's' : ''} franchie{run.stage > 1 ? 's' : ''} · {run.gamesPlayed} parties
          </strong>
        )}
      </div>
      <ol className="track-games">
        {steps.map((st) => {
          const cls = st <= run.stage ? 'win' : st === step && active ? 'next' : 'future';
          const cap = isCaptureStep(st, rules);
          return (
            <li key={st} className={`tg ${cls} ${cap ? 'cap' : ''}`} title={`Étape ${st} · ${rankLabel(st - 1, tiers)}${cap ? ' · game de capture' : ''}`}>
              <span>{st}</span>
              {cap && <i>◎</i>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
