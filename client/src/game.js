import { createContext, useContext } from 'react';

export const GameContext = createContext(null);
export const useGame = () => useContext(GameContext);

export function champInfo(dd, id) {
  const c = dd?.champions?.[String(id)];
  return {
    name: c?.name ?? `#${id}`,
    title: c?.title ?? '',
    tags: c?.tags ?? [],
    img: c ? `https://ddragon.leagueoflegends.com/cdn/${dd.version}/img/champion/${c.id}.png` : null,
    splash: c ? `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c.id}_0.jpg` : null,
  };
}

export const displayName = (dd, c) => c.nickname || champInfo(dd, c.championId).name;

/** Progression (victoires) → rang : Fer 4 … Fer 1, Bronze 4 … Challenger (sans fin). Même logique que server/rules.js. */
export function rankOf(progress, tiers) {
  let p = progress;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!t.divisions) return { tier: i, name: t.name, division: null, extraWins: p, label: t.name, doneInTier: 0, sizeOfTier: null };
    if (p < t.divisions)
      return { tier: i, name: t.name, division: t.divisions - p, label: `${t.name} ${t.divisions - p}`, doneInTier: p, sizeOfTier: t.divisions };
    p -= t.divisions;
  }
  const last = tiers.at(-1);
  return { tier: tiers.length - 1, name: last.name, division: 1, label: `${last.name} 1`, completed: true, doneInTier: last.divisions, sizeOfTier: last.divisions };
}

/** Victoires nécessaires pour atteindre le dernier palier. */
export const stepsToTop = (tiers) => tiers.slice(0, -1).reduce((a, t) => a + (t.divisions ?? 0), 0);

/** Libellé complet, avec les victoires cumulées en Challenger. */
export function rankLabel(progress, tiers) {
  const r = rankOf(progress, tiers);
  return r.division === null && r.extraWins > 0 ? `${r.label} · +${r.extraWins} V` : r.label;
}

/** Étape n = la n-ième division à gagner (1 = Fer 4). Même règle que server/rules.js. */
export function isCaptureStep(step, rules) {
  if (step <= rules.captureFirstSteps) return true;
  return (step - rules.captureFirstSteps) % rules.captureEvery === 0;
}

export function nextCaptureStep(from, rules) {
  let n = Math.max(1, from);
  while (!isCaptureStep(n, rules)) n++;
  return n;
}

export const STATUS = {
  starter: { label: 'Choix du starter', cls: 'st-starter' },
  active: { label: 'En cours', cls: 'st-active' },
  won: { label: 'Victoire', cls: 'st-won' },
  lost: { label: 'Défaite', cls: 'st-lost' },
  abandoned: { label: 'Abandonné', cls: 'st-abandoned' },
};

export const QUEUES = { 400: 'Draft', 420: 'Classée Solo/Duo', 430: 'Aveugle', 440: 'Classée Flex', 450: 'ARAM', 490: 'Partie rapide', 700: 'Clash' };

export const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtDuration = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const kda = (s) => ((s.kills + s.assists) / Math.max(1, s.deaths)).toFixed(2);
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

export const QUEUE_MODE_LABEL = { normal: 'Normal', ranked: 'Classé' };

export const gradeClass = (letter) =>
  ({ 'S+': 'g-splus', S: 'g-s', A: 'g-a', B: 'g-b', C: 'g-c', D: 'g-d' })[letter] ?? 'g-none';

export const badgeById = (config, id) => config.badges.find((b) => b.id === id);
