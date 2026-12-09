import { fmtDateTime, useGame } from '../game.js';

/** Tous les badges du jeu, ceux obtenus dans ce run sont allumés. */
export default function BadgesPanel({ run }) {
  const { config } = useGame();
  const got = Object.fromEntries(run.badges.map((b) => [b.id, b]));
  const score = run.derived?.badgeScore ?? 0;

  return (
    <div className="badges">
      <div className="badge-score">
        <div>
          <span className="muted small">Score de badges</span>
          <strong>
            {score} <small>/ {config.maxBadgeScore} pts</small>
          </strong>
        </div>
        <div>
          <span className="muted small">Badges obtenus</span>
          <strong>
            {run.badges.length} <small>/ {config.badges.length}</small>
          </strong>
        </div>
        <div className="progress">
          <div className="progress-bar" style={{ width: `${(score / config.maxBadgeScore) * 100}%` }} />
        </div>
      </div>
      {Object.entries(config.badgeCategories).map(([cat, label]) => (
        <section key={cat}>
          <h3 className="section-title">{label}</h3>
          <div className="badge-grid">
            {config.badges
              .filter((b) => b.cat === cat)
              .map((b) => {
                const g = got[b.id];
                return (
                  <div key={b.id} className={`badge-card ${g ? 'earned' : ''}`}>
                    <span className="badge-icon">{b.icon}</span>
                    <div className="badge-body">
                      <strong>{b.name}</strong>
                      <span>{b.desc}</span>
                      {g && (
                        <small>
                          Obtenu {g.game ? `à la partie ${g.game}` : ''} · {fmtDateTime(g.at)}
                        </small>
                      )}
                    </div>
                    <span className="badge-pts">{b.points} pts</span>
                  </div>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
