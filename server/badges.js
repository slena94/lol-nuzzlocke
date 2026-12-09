// Badges de réussite. Chaque badge s'obtient une fois par run et rapporte des points selon sa difficulté.
// ctx = { run, entry (partie comptée concernée), champ (champion joué), rank (rangOf du run) }

const dexKilled = (run) => Object.keys(run.pokedex.killed).length;
const dexCaptured = (run) => Object.values(run.pokedex.obtained).filter((o) => o.via === 'capture').length;
const counted = (ctx) => ctx.entry?.counted;

export const BADGE_CATEGORIES = {
  combat: 'Combat',
  streak: 'Séries',
  dex: 'Pokédex',
  progress: 'Progression',
};

export const BADGES = [
  // --- Combat (sur une partie) ---
  { id: 'first_win', cat: 'combat', icon: '🏆', name: 'Premier pas', desc: 'Gagner une première partie', points: 5,
    test: (c) => counted(c) && c.entry.win },
  { id: 'clean_win', cat: 'combat', icon: '🛡️', name: 'Intouchable', desc: 'Gagner une partie sans mourir', points: 15,
    test: (c) => counted(c) && c.entry.win && c.entry.deaths === 0 },
  { id: 'kills_10', cat: 'combat', icon: '⚔️', name: 'Massacre', desc: '10 kills ou plus dans une partie', points: 20,
    test: (c) => counted(c) && c.entry.kills >= 10 },
  { id: 'triple', cat: 'combat', icon: '🗡️', name: 'Triple kill', desc: 'Réussir un triple kill', points: 10,
    test: (c) => counted(c) && c.entry.largestMultiKill >= 3 },
  { id: 'quadra', cat: 'combat', icon: '💥', name: 'Quadra kill', desc: 'Réussir un quadra kill', points: 25,
    test: (c) => counted(c) && c.entry.largestMultiKill >= 4 },
  { id: 'penta', cat: 'combat', icon: '👑', name: 'Pentakill', desc: 'Réussir un pentakill', points: 50,
    test: (c) => counted(c) && c.entry.largestMultiKill >= 5 },
  { id: 'grade_s', cat: 'combat', icon: '⭐', name: 'Note S', desc: 'Obtenir la note S ou mieux sur une partie', points: 15,
    test: (c) => counted(c) && c.entry.score >= 80 },
  { id: 'grade_splus', cat: 'combat', icon: '🌟', name: 'Note S+', desc: 'Obtenir la note S+ sur une partie', points: 30,
    test: (c) => counted(c) && c.entry.score >= 90 },
  { id: 'herb_saved', cat: 'combat', icon: '🌿', name: 'In extremis', desc: 'Survivre à une défaite grâce à une Herbe rappel', points: 10,
    test: (c) => counted(c) && c.entry.herbUsed },

  // --- Séries ---
  { id: 'streak_3', cat: 'streak', icon: '🔥', name: 'En feu', desc: '3 victoires d’affilée', points: 10,
    test: (c) => c.run.counters.winStreak >= 3 },
  { id: 'streak_5', cat: 'streak', icon: '🔥', name: 'Inarrêtable', desc: '5 victoires d’affilée', points: 25,
    test: (c) => c.run.counters.winStreak >= 5 },
  { id: 'streak_10', cat: 'streak', icon: '☄️', name: 'Légendaire', desc: '10 victoires d’affilée', points: 60,
    test: (c) => c.run.counters.winStreak >= 10 },
  { id: 'deathless_3', cat: 'streak', icon: '👻', name: 'Fantôme', desc: '3 parties d’affilée sans mourir une seule fois', points: 30,
    test: (c) => c.run.counters.deathlessStreak >= 3 },
  { id: 'kills_50', cat: 'streak', icon: '🩸', name: 'Chasseur de primes', desc: '50 kills au total pendant le run', points: 10,
    test: (c) => c.run.counters.totalKills >= 50 },
  { id: 'kills_150', cat: 'streak', icon: '🩸', name: 'Faucheur', desc: '150 kills au total pendant le run', points: 25,
    test: (c) => c.run.counters.totalKills >= 150 },
  { id: 'kills_300', cat: 'streak', icon: '💀', name: 'Fléau de la Faille', desc: '300 kills au total pendant le run', points: 50,
    test: (c) => c.run.counters.totalKills >= 300 },

  // --- Pokédex ---
  { id: 'dex_kill_10', cat: 'dex', icon: '👁️', name: 'Éclaireur', desc: '10 champions différents tués', points: 10,
    test: (c) => dexKilled(c.run) >= 10 },
  { id: 'dex_kill_25', cat: 'dex', icon: '👁️', name: 'Traqueur', desc: '25 champions différents tués', points: 20,
    test: (c) => dexKilled(c.run) >= 25 },
  { id: 'dex_kill_50', cat: 'dex', icon: '📖', name: 'Encyclopédiste', desc: '50 champions différents tués', points: 40,
    test: (c) => dexKilled(c.run) >= 50 },
  { id: 'dex_kill_100', cat: 'dex', icon: '📚', name: 'Maître du Pokédex', desc: '100 champions différents tués', points: 80,
    test: (c) => dexKilled(c.run) >= 100 },
  { id: 'dex_cap_3', cat: 'dex', icon: '◎', name: 'Collectionneur', desc: '3 champions capturés', points: 10,
    test: (c) => dexCaptured(c.run) >= 3 },
  { id: 'dex_cap_6', cat: 'dex', icon: '◎', name: 'Dresseur', desc: '6 champions capturés', points: 20,
    test: (c) => dexCaptured(c.run) >= 6 },
  { id: 'dex_cap_10', cat: 'dex', icon: '◉', name: 'Maître dresseur', desc: '10 champions capturés', points: 40,
    test: (c) => dexCaptured(c.run) >= 10 },
  { id: 'full_team', cat: 'dex', icon: '🛡', name: 'Équipe au complet', desc: 'Avoir 6 champions dans l’équipe', points: 15,
    test: (c) => c.run.champions.filter((x) => x.status === 'team').length >= 6 },

  // --- Progression ---
  { id: 'tier_bronze', cat: 'progress', icon: '🥉', name: 'Sorti du Fer', desc: 'Atteindre Bronze', points: 5,
    test: (c) => c.rank.tier >= 1 },
  { id: 'tier_gold', cat: 'progress', icon: '🥇', name: 'Âge d’or', desc: 'Atteindre Or', points: 15,
    test: (c) => c.rank.tier >= 3 },
  { id: 'tier_diamond', cat: 'progress', icon: '💎', name: 'Diamant brut', desc: 'Atteindre Diamant', points: 30,
    test: (c) => c.rank.tier >= 6 },
  { id: 'tier_master', cat: 'progress', icon: '🎖️', name: 'Maîtrise', desc: 'Atteindre Maître', points: 45,
    test: (c) => c.rank.tier >= 7 },
  { id: 'tier_challenger', cat: 'progress', icon: '🏅', name: 'Challenger', desc: 'Atteindre Challenger', points: 75,
    test: (c) => c.rank.tier >= 9 },
  { id: 'level_10', cat: 'progress', icon: '⬆️', name: 'Vétéran', desc: 'Monter un champion au niveau 10', points: 15,
    test: (c) => c.run.champions.some((x) => x.level >= 10) },
  { id: 'level_20', cat: 'progress', icon: '⏫', name: 'Légende vivante', desc: 'Monter un champion au niveau 20', points: 35,
    test: (c) => c.run.champions.some((x) => x.level >= 20) },
  { id: 'loyal_starter', cat: 'progress', icon: '🤝', name: 'Fidèle compagnon', desc: 'Starter toujours en vie après 20 parties', points: 25,
    test: (c) => c.run.gamesPlayed >= 20 && c.run.champions.some((x) => x.acquired.type === 'starter' && x.status === 'team') },
];

const BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));

/** Attribue les nouveaux badges. Retourne la liste des ids obtenus. */
export function awardBadges(ctx) {
  const run = ctx.run;
  const have = new Set(run.badges.map((b) => b.id));
  const won = [];
  for (const b of BADGES) {
    if (have.has(b.id)) continue;
    let ok = false;
    try {
      ok = b.test(ctx);
    } catch {}
    if (ok) {
      run.badges.push({ id: b.id, at: new Date().toISOString(), game: run.gamesPlayed });
      won.push(b.id);
    }
  }
  return won;
}

export const badgeScore = (run) => run.badges.reduce((a, b) => a + (BY_ID[b.id]?.points ?? 0), 0);
export const maxBadgeScore = BADGES.reduce((a, b) => a + b.points, 0);

/** Définitions sans les fonctions de test, pour l'interface. */
export const publicBadges = () => BADGES.map(({ test, ...b }) => b);
