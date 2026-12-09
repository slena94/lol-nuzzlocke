import { useState } from 'react';
import ChampIcon from './ChampIcon.jsx';
import { champInfo, displayName, useGame } from '../game.js';

const R = 150;
const SPIN_MS = 4800;

function arc(i, n) {
  const a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
  const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M 0 0 L ${R * Math.cos(a0)} ${R * Math.sin(a0)} A ${R} ${R} 0 ${large} 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)} Z`;
}

export default function Roulette({ run, onSpin, onResolve, onDone }) {
  const { dd, rules } = useGame();
  // Instantané de la capture : le run est mis à jour pendant l'animation.
  const [p] = useState(run.pendingCapture);
  const [candidates] = useState(p?.candidates ?? []);
  const [phase, setPhase] = useState(p?.result ? 'choose' : 'ready'); // ready | spinning | added | choose
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState(p?.result ?? null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const n = candidates.length;
  const seg = 360 / n;

  const spin = async () => {
    setBusy(true);
    setError(null);
    try {
      const { spin } = await onSpin();
      const idx = candidates.indexOf(spin.result);
      const jitter = (Math.random() - 0.5) * seg * 0.6;
      setResult(spin.result);
      setRotation(360 * 7 + (360 - (idx + 0.5) * seg) + jitter);
      setPhase('spinning');
      setTimeout(() => setPhase(spin.needsChoice ? 'choose' : 'added'), SPIN_MS + 200);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (body) => {
    setBusy(true);
    try {
      await onResolve(body);
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const team = run.champions.filter((c) => c.status === 'team');
  const resultName = result ? champInfo(dd, result).name : '';

  return (
    <div className="modal-backdrop">
      <div className="modal roulette-modal">
        <h2>Game de capture n°{p?.gameNumber}</h2>
        <p className="muted">
          {n > 1
            ? `Vous avez achevé ${n} champions différents. La roulette décide lequel rejoint votre équipe.`
            : 'Un seul champion achevé : la roulette ne peut que tomber sur lui.'}
        </p>

        <div className="wheel-zone">
          <div className="wheel-pointer">▼</div>
          <svg viewBox={`-${R + 8} -${R + 8} ${2 * R + 16} ${2 * R + 16}`} className="wheel">
            <circle r={R + 6} className="wheel-rim" />
            <g
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: phase === 'spinning' ? `transform ${SPIN_MS}ms cubic-bezier(.12,.72,.08,1)` : 'none',
              }}
            >
              {candidates.map((id, i) => {
                const mid = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2;
                const cx = R * 0.62 * Math.cos(mid);
                const cy = R * 0.62 * Math.sin(mid);
                const img = champInfo(dd, id).img;
                return (
                  <g key={id}>
                    {n === 1 ? <circle r={R} className="seg seg-0" /> : <path d={arc(i, n)} className={`seg seg-${i % 3}`} />}
                    <clipPath id={`wc-${id}`}>
                      <circle cx={cx} cy={cy} r={Math.min(30, R * Math.sin(Math.PI / n) * 0.5 + 8)} />
                    </clipPath>
                    {dd.offline || !img ? (
                      <text x={cx} y={cy + 6} className="wheel-text">
                        {champInfo(dd, id).name.slice(0, 3)}
                      </text>
                    ) : (
                      <image
                        href={img}
                        x={cx - 30}
                        y={cy - 30}
                        width="60"
                        height="60"
                        clipPath={`url(#wc-${id})`}
                        transform={`rotate(${((i + 0.5) / n) * 360} ${cx} ${cy})`}
                      />
                    )}
                  </g>
                );
              })}
            </g>
            <circle r="18" className="wheel-hub" />
          </svg>
        </div>

        <ul className="candidate-list">
          {candidates.map((id) => (
            <li key={id} className={phase !== 'ready' && phase !== 'spinning' && id === result ? 'picked' : ''}>
              <ChampIcon id={id} size={28} /> {champInfo(dd, id).name}
            </li>
          ))}
        </ul>

        {error && <div className="alert">{error}</div>}

        {phase === 'ready' && (
          <button className="btn btn-primary btn-lg" onClick={spin} disabled={busy}>
            Lancer la roulette
          </button>
        )}
        {phase === 'spinning' && <div className="muted center">La roue tourne…</div>}
        {phase === 'added' && (
          <div className="capture-result">
            <ChampIcon id={result} size={72} />
            <p>
              <strong>{resultName}</strong> rejoint votre équipe !
            </p>
            <button className="btn btn-primary" onClick={onDone}>
              Continuer
            </button>
          </div>
        )}
        {phase === 'choose' && (
          <div className="capture-result">
            <ChampIcon id={result} size={72} />
            <p>
              <strong>{resultName}</strong> veut vous rejoindre, mais votre équipe est pleine ({rules.maxTeam}/{rules.maxTeam}).
              <br />
              Relâchez un champion pour lui faire de la place, ou laissez-le partir.
            </p>
            <div className="release-grid">
              {team.map((c) => (
                <button key={c.uid} className="release-btn" disabled={busy} onClick={() => resolve({ replaceUid: c.uid })}>
                  <ChampIcon id={c.championId} size={44} />
                  <span>Relâcher {displayName(dd, c)}</span>
                </button>
              ))}
            </div>
            <button className="btn btn-ghost" disabled={busy} onClick={() => resolve({ decline: true })}>
              Laisser partir {resultName}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
