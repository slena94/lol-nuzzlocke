import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { STATUS, fmtDate, rankLabel, stepsToTop, useGame, QUEUE_MODE_LABEL } from '../game.js';
import Grade from '../components/Grade.jsx';
import ChampIcon from '../components/ChampIcon.jsx';

export default function Home() {
  const { config, rules, user } = useGame();
  const simOnly = !config.riotEnabled;
  const nav = useNavigate();
  const [runs, setRuns] = useState(null);
  const [riotId, setRiotId] = useState(() => localStorage.getItem('riotId') ?? '');
  const [platform, setPlatform] = useState(() => localStorage.getItem('platform') ?? 'EUW');
  const [mode, setMode] = useState(config.riotEnabled ? 'riot' : 'mock');
  const cannotCreate = simOnly && !user.canSimulate;
  const [queueMode, setQueueMode] = useState(() => localStorage.getItem('queueMode') ?? 'ranked');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.runs().then(setRuns).catch((e) => setError(e.message));
  }, []);

  const create = async (e) => {
    e.preventDefault();
    const [gameName, tagLine] = riotId.split('#');
    if (!gameName || !tagLine) return setError('Format attendu : NomDeJeu#TAG');
    setBusy(true);
    setError(null);
    try {
      try {
        localStorage.setItem('riotId', riotId);
        localStorage.setItem('platform', platform);
        localStorage.setItem('queueMode', queueMode);
      } catch {}
      const run = await api.createRun({ gameName, tagLine, platform, mode, queueMode });
      nav(`/run/${run.id}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const active = runs?.filter((r) => r.status === 'active' || r.status === 'starter') ?? [];
  const past = runs?.filter((r) => !(r.status === 'active' || r.status === 'starter')) ?? [];
  const best = past.reduce((b, r) => Math.max(b, r.stage), 0);

  return (
    <div className="home">
      {!user.hasRecovery && (
        <div className="alert">
          Vous n’avez pas de code de secours : sans lui, un mot de passe oublié ne pourra être récupéré que par e-mail.{' '}
          <Link to="/compte">Créer mon code</Link>
        </div>
      )}
      <section className="hero">
        <div>
          <h1>Nuzlocke de la Faille</h1>
          <p>
            Un starter tiré au sort, des champions capturés au combat, et chaque défaite est définitive. Grimpez de Fer 4 à {rules.tiers.at(-1).name}, une
            division par victoire. Au sommet, le run continue jusqu’à la chute de votre dernier champion.
          </p>
        </div>
        <form className="new-run" onSubmit={create}>
          <h2>Nouveau run</h2>
          <label>
            Riot ID
            <input value={riotId} onChange={(e) => setRiotId(e.target.value)} placeholder="Faker#KR1" required />
          </label>
          <label>
            Serveur
            <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {Object.entries(config.platforms).map(([k, label]) => (
                <option key={k} value={k}>
                  {k} — {label}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">Mode de jeu</span>
            <div className="seg-control">
              {Object.entries(config.rules.queueModes).map(([k, m]) => (
                <button key={k} type="button" className={queueMode === k ? 'on' : ''} onClick={() => setQueueMode(k)} title={m.desc}>
                  {m.label}
                  <small>{m.desc}</small>
                </button>
              ))}
            </div>
          </div>
          {config.riotEnabled && user.canSimulate && (
            <div className="seg-control">
              <button type="button" className={mode === 'riot' ? 'on' : ''} onClick={() => setMode('riot')}>
                Parties réelles
              </button>
              <button type="button" className={mode === 'mock' ? 'on' : ''} onClick={() => setMode('mock')}>
                Simulation
              </button>
            </div>
          )}
          {error && <div className="alert">{error}</div>}
          {cannotCreate && <div className="alert">L’API Riot n’est pas configurée sur ce serveur : impossible de lancer un run pour l’instant.</div>}
          <button className="btn btn-primary btn-lg" disabled={busy || cannotCreate}>
            {busy ? 'Tirage…' : 'Tirer mes 3 starters'}
          </button>
        </form>
      </section>

      {runs === null ? (
        <div className="loading">Chargement de l’historique…</div>
      ) : (
        <>
          {active.length > 0 && (
            <section>
              <h2 className="section-title">Runs en cours</h2>
              <div className="run-list">
                {active.map((r) => (
                  <RunCard key={r.id} r={r} />
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="section-title">
              Historique
              <Link to="/pokedex" className="dex-link">
                📖 Pokédex global
              </Link>
              {past.length > 0 && (
                <span className="muted small">
                  {' '}
                  · {past.length} run{past.length > 1 ? 's' : ''} · {past.filter((r) => r.status === 'won').length} gagné(s) · meilleur rang :{' '}
                  {rankLabel(best, rules.tiers)}
                </span>
              )}
            </h2>
            {past.length === 0 ? (
              <p className="muted">Aucun run terminé pour l’instant.</p>
            ) : (
              <div className="run-list">
                {past.map((r) => (
                  <RunCard key={r.id} r={r} onDelete={async () => {
                    if (!confirm('Supprimer définitivement ce run de l’historique ?')) return;
                    await api.deleteRun(r.id);
                    setRuns((rs) => rs.filter((x) => x.id !== r.id));
                  }} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function RunCard({ r, onDelete }) {
  const { rules } = useGame();
  const s = STATUS[r.status];
  return (
    <div className={`run-card ${s.cls}`}>
      <Link to={`/run/${r.id}`} className="run-card-link">
        <div className="run-card-head">
          <span className={`status ${s.cls}`}>{s.label}</span>
          {r.mode === 'mock' && <span className="pill">Simulation</span>}
          {r.queueMode && <span className="pill">{QUEUE_MODE_LABEL[r.queueMode]}</span>}
          <span className="muted small">{fmtDate(r.startedAt ?? r.createdAt)}</span>
        </div>
        <div className="run-card-player">
          <span>
            {r.player.gameName}
            <span className="tagline">#{r.player.tagLine}</span>
          </span>
          {r.note.letter !== '—' && (
            <span className="card-note" title={`Note ${r.status === 'active' ? 'provisoire' : 'finale'} : ${r.note.score}/100`}>
              <Grade letter={r.note.letter} />
            </span>
          )}
        </div>
        <div className="progress">
          <div className="progress-bar" style={{ width: `${Math.min(1, r.stage / stepsToTop(rules.tiers)) * 100}%` }} />
        </div>
        <div className="run-card-stats">
          <span>
            <strong className="rank-text">{rankLabel(r.stage, rules.tiers)}</strong>
          </span>
          <span>{r.gamesPlayed} parties</span>
          <span>
            {r.captures} capture{r.captures > 1 ? 's' : ''}
          </span>
          <span className={r.deaths ? 'bad' : ''}>
            {r.deaths} mort{r.deaths > 1 ? 's' : ''}
          </span>
          <span>
            {r.badgeScore} pts · {r.badgeCount} badge{r.badgeCount > 1 ? 's' : ''}
          </span>
        </div>
        <div className="run-card-dex">
          <span title="Champions différents rencontrés en partie">👁 {r.dex.seen ?? r.dex.killed} vus</span>
          <span title="Champions différents tués">⚔ {r.dex.killed} tués</span>
          <span title="Champions différents obtenus (starter et captures)">◎ {r.dex.obtained} obtenus</span>
        </div>
        <div className="run-card-team">
          {r.starter && <ChampIcon id={r.starter.championId} size={34} title="Starter" className="starter-ring" dead={!r.team.some((c) => c.championId === r.starter.championId)} />}
          {r.team
            .filter((c) => c.championId !== r.starter?.championId)
            .map((c, i) => (
              <ChampIcon key={i} id={c.championId} size={34} title={c.nickname ?? undefined} />
            ))}
        </div>
      </Link>
      <Link to={`/run/${r.id}#pokedex`} className="card-dex-btn">
        Voir le Pokédex
      </Link>
      {onDelete && (
        <button className="del" title="Supprimer" onClick={onDelete}>
          ×
        </button>
      )}
    </div>
  );
}
