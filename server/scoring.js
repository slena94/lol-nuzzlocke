// Notes de partie et note de fin de run.
// L'API Riot n'expose pas la note S+/S/A… du client : on calcule la nôtre à partir des stats de la partie.

export const GRADES = [
  { min: 90, letter: 'S+' },
  { min: 80, letter: 'S' },
  { min: 65, letter: 'A' },
  { min: 50, letter: 'B' },
  { min: 35, letter: 'C' },
  { min: 0, letter: 'D' },
];

export const letterOf = (score) => GRADES.find((g) => score >= g.min).letter;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Note d'une partie sur 100 :
 *  KDA (30) · participation aux kills (20) · part des dégâts de l'équipe (20) · CS/min (15) · victoire (15)
 */
export function gameScore(m) {
  const me = m.me;
  const kda = (me.kills + me.assists) / Math.max(1, me.deaths);
  const kp = m.teamKills ? (me.kills + me.assists) / m.teamKills : 0.5;
  const dmgShare = m.teamDamage ? me.damage / m.teamDamage : 0.2;
  const csm = m.gameDuration ? me.cs / (m.gameDuration / 60) : 0;
  const parts = {
    kda: clamp01(kda / 5) * 30,
    kp: clamp01(kp / 0.7) * 20,
    damage: clamp01(dmgShare / 0.3) * 20,
    cs: clamp01(csm / 8) * 15,
    win: me.win ? 15 : 0,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  return { score, letter: letterOf(score) };
}

/** Victoires visées pour la note maximale de rang : Challenger + 4 victoires. */
const RANK_TARGET = 40;
/** Score de badges visé pour la note maximale de badges. */
const BADGE_TARGET = 400;

/**
 * Note du run sur 100 (provisoire tant que le run est en cours) :
 *  rang atteint (40) · qualité moyenne des parties (25) · score de badges (20) · taux de victoire (15)
 */
export function runScore(run, badgeScore) {
  const counted = run.matches.filter((m) => m.counted);
  if (!counted.length) return { score: 0, letter: '—', parts: { rank: 0, quality: 0, badges: 0, winrate: 0 }, avgGame: null };
  const avgGame = counted.reduce((a, m) => a + (m.score ?? 50), 0) / counted.length;
  const wins = counted.filter((m) => m.win).length;
  const parts = {
    rank: clamp01(run.stage / RANK_TARGET) * 40,
    quality: (avgGame / 100) * 25,
    badges: clamp01(badgeScore / BADGE_TARGET) * 20,
    winrate: (wins / counted.length) * 15,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  return {
    score,
    letter: letterOf(score),
    avgGame: Math.round(avgGame),
    avgGameLetter: letterOf(avgGame),
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])),
  };
}
