import { useState } from 'react';
import { champInfo, useGame } from '../game.js';

export default function StarterPick({ run, onChoose }) {
  const { dd } = useGame();
  const [busy, setBusy] = useState(null);
  return (
    <section className="starter">
      <h1>Choisissez votre starter</h1>
      <p className="muted">
        Trois champions ont été tirés au sort. Celui que vous choisissez sera votre seul compagnon au début du run. Les parties
        jouées avant ce choix ne comptent pas.
      </p>
      <div className="starter-grid">
        {run.starterChoices.map((id, i) => {
          const info = champInfo(dd, id);
          return (
            <button
              key={id}
              className="starter-card"
              style={{ animationDelay: `${i * 140}ms` }}
              disabled={!!busy}
              onClick={async () => {
                setBusy(id);
                try {
                  await onChoose(id);
                } finally {
                  setBusy(null);
                }
              }}
            >
              <div className="starter-art">{info.splash && <img src={info.splash} alt="" />}</div>
              <div className="starter-meta">
                <strong>{info.name}</strong>
                <span>{info.title}</span>
                <small>{info.tags.join(' · ')}</small>
              </div>
              <span className="btn btn-primary">{busy === id ? '…' : 'Je te choisis !'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
