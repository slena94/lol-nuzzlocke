// Moteur de règles du Nuzlocke LoL — fonctions pures, sans accès réseau ni disque.
import crypto from 'node:crypto';
import { gameScore, runScore } from './scoring.js';
import { awardBadges, badgeScore } from './badges.js';

const fail = (message) => Object.assign(new Error(message), { status: 400 });

// Paliers de classement. divisions: null = palier sans fin (on y reste et on cumule les victoires).
export const TIERS = [
  { id: 'iron', name: 'Fer', divisions: 4 },
  { id: 'bronze', name: 'Bronze', divisions: 4 },
  { id: 'silver', name: 'Argent', divisions: 4 },
  { id: 'gold', name: 'Or', divisions: 4 },
  { id: 'platinum', name: 'Platine', divisions: 4 },
  { id: 'emerald', name: 'Émeraude', divisions: 4 },
  { id: 'diamond', name: 'Diamant', divisions: 4 },
  { id: 'master', name: 'Maître', divisions: 4 },
  { id: 'grandmaster', name: 'Grand Maître', divisions: 4 },
  { id: 'challenger', name: 'Challenger', divisions: null },
];

// Files acceptées selon le mode choisi au début du run.
// 400 Draft, 420 Solo/Duo, 430 Aveugle, 440 Flex, 490 Partie rapide, 700 Clash
export const QUEUE_MODES = {
  normal: { label: 'Normal', desc: 'Draft, Aveugle, Partie rapide', queues: [400, 430, 490] },
  ranked: { label: 'Classé', desc: 'Solo/Duo et Flex', queues: [420, 440] },
};
const LEGACY_QUEUES = [400, 420, 430, 440, 490, 700]; // runs créés avant le choix du mode

export const RULES = {
  startersDrawn: 3,
  // Games de capture : comptées en étapes (étape n = la n-ième division à gagner : 1 = Fer 4, 2 = Fer 3…).
  // Une défaite ne fait pas avancer d'étape : perdre une game de capture laisse sur une game de capture.
  captureFirstSteps: 5, // les 5 premières étapes sont des games de capture
  captureEvery: 4, // ensuite, une étape sur 4 (9, 13, 17… = première division de chaque palier)
  maxTeam: 6,
  maxObedience: 5,
  startLevel: 1,
  herbEvery: 5, // une Herbe rappel aux niveaux 5, 10, 15…
  neglectLimit: 10, // libéré après 10 parties sans jouer
  minGameDurationSec: 300, // en dessous : remake, ignoré
  queueModes: QUEUE_MODES,
  tiers: TIERS,
};

/** Nombre de victoires pour finir le run (Infinity si un palier est sans fin). */
export function totalSteps(tiers = RULES.tiers) {
  return tiers.some((t) => !t.divisions) ? Infinity : tiers.reduce((a, t) => a + t.divisions, 0);
}

/**
 * Convertit la progression (nombre de victoires comptées) en rang.
 * Fer 4 → Fer 3 → Fer 2 → Fer 1 → Bronze 4 … → Challenger (+ victoires cumulées).
 */
export function rankOf(progress, tiers = RULES.tiers) {
  let p = progress;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!t.divisions) return { tier: i, name: t.name, division: null, extraWins: p, label: t.name };
    if (p < t.divisions) return { tier: i, name: t.name, division: t.divisions - p, label: `${t.name} ${t.divisions - p}` };
    p -= t.divisions;
  }
  const last = tiers.at(-1);
  return { tier: tiers.length - 1, name: last.name, division: 1, label: `${last.name} 1`, completed: true };
}

/** L'étape n (1 = première division à gagner) est-elle une game de capture ? */
export function isCaptureStep(step, rules = RULES) {
  if (step <= rules.captureFirstSteps) return true;
  return (step - rules.captureFirstSteps) % rules.captureEvery === 0;
}

/** Prochaine étape de capture à partir de l'étape n (incluse). */
export function nextCaptureStep(fromStep, rules = RULES) {
  let n = Math.max(1, fromStep);
  while (!isCaptureStep(n, rules)) n++;
  return n;
}

/** Étape en cours d'un run : la prochaine division à gagner. */
export const currentStep = (run) => run.stage + 1;

export const team = (run) => run.champions.filter((c) => c.status === 'team');
export const queuesFor = (run) => QUEUE_MODES[run.queueMode]?.queues ?? LEGACY_QUEUES;

export function newChampion(championId, acquired) {
  return {
    uid: crypto.randomUUID(),
    championId: String(championId),
    nickname: null,
    status: 'team',
    obedience: RULES.maxObedience,
    level: RULES.startLevel,
    herb: false, // Herbe rappel en réserve (non cumulable)
    neglect: 0, // parties consécutives sans jouer
    acquired: { ...acquired, at: acquired.at ?? new Date().toISOString() },
    died: null,
    released: null,
    stats: { games: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, damage: 0, cs: 0, gold: 0, timePlayed: 0, scoreSum: 0, herbsUsed: 0 },
  };
}

export function drawStarters(allChampionIds, rng = Math.random, n = RULES.startersDrawn) {
  const pool = [...allChampionIds];
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

const emptyCounters = () => ({ winStreak: 0, bestWinStreak: 0, deathlessStreak: 0, totalKills: 0, herbSaves: 0 });

export function createRun({ player, mode, starterChoices, queueMode = 'ranked' }) {
  if (!QUEUE_MODES[queueMode]) throw fail('Mode de jeu inconnu.');
  return {
    id: crypto.randomUUID(),
    version: 2,
    createdAt: new Date().toISOString(),
    startedAt: null,
    endedAt: null,
    status: 'starter', // starter | active | won | lost | abandoned
    mode, // riot | mock (source des parties)
    queueMode, // normal | ranked
    player,
    starterChoices: starterChoices.map(String),
    stage: 0, // progression = nombre de victoires comptées (voir rankOf)
    gamesPlayed: 0, // parties comptabilisées
    champions: [],
    matches: [],
    processedMatchIds: [],
    pendingCapture: null,
    pokedex: { seen: {}, killed: {}, obtained: {} },
    badges: [],
    counters: emptyCounters(),
    lastSyncAt: null,
    events: [],
  };
}

/** Met à niveau un run créé par une version précédente du site. */
export function ensureRun(run) {
  if (run.pokedex) run.pokedex.seen ??= {}; // ajouté après la v2 : vus = rencontrés en partie
  if (run.version >= 2) return run;
  run.queueMode ??= null; // null = toutes les files de la Faille, comme avant
  run.badges ??= [];
  run.counters ??= emptyCounters();
  run.pokedex ??= { seen: {}, killed: {}, obtained: {} };
  for (const c of run.champions) {
    c.level ??= RULES.startLevel + c.stats.wins;
    c.herb ??= false;
    c.neglect ??= 0;
    c.stats.scoreSum ??= 0;
    c.stats.herbsUsed ??= 0;
    run.pokedex.obtained[c.championId] ??= { via: c.acquired.type, game: c.acquired.game };
  }
  for (const m of run.matches) {
    for (const id of m.capture?.killed ?? []) addKill(run, id, m.gameNumber);
    if (m.counted) {
      run.counters.totalKills += m.kills;
      if (m.win) {
        run.counters.winStreak++;
        run.counters.bestWinStreak = Math.max(run.counters.bestWinStreak, run.counters.winStreak);
      } else run.counters.winStreak = 0;
    }
  }
  run.version = 2;
  return run;
}

export function chooseStarter(run, championId) {
  if (run.status !== 'starter') throw fail('Le starter a déjà été choisi.');
  if (!run.starterChoices.includes(String(championId))) throw fail('Ce Pokémon ne fait pas partie du tirage.');
  const now = new Date().toISOString();
  run.champions.push(newChampion(championId, { type: 'starter', game: 0, at: now }));
  run.pokedex.obtained[String(championId)] = { via: 'starter', game: 0 };
  run.status = 'active';
  run.startedAt = now;
  log(run, 'starter', { championId: String(championId) });
  return run;
}

function log(run, type, data = {}) {
  run.events.push({ type, at: new Date().toISOString(), ...data });
}

/** Champions rencontrés dans une partie comptée (alliés et adversaires). */
function addSeen(run, participants, gameNumber) {
  for (const id of new Set(Object.values(participants ?? {}).map(String))) {
    const v = (run.pokedex.seen[id] ??= { count: 0, first: gameNumber });
    v.count++;
  }
}

function addKill(run, championId, gameNumber) {
  const k = (run.pokedex.killed[String(championId)] ??= { count: 0, first: gameNumber });
  k.count++;
}

/**
 * Détermine comment une partie doit être traitée.
 * m = partie normalisée : { matchId, gameCreation, gameDuration, queueId, remake, me: { championId, win, ... } }
 */
export function classifyMatch(run, m, rules = RULES) {
  if (m.remake || m.gameDuration < rules.minGameDurationSec) return { kind: 'ignored', reason: 'Remake' };
  if (!queuesFor(run).includes(m.queueId)) {
    const mode = QUEUE_MODES[run.queueMode];
    return { kind: 'ignored', reason: mode ? `Hors mode ${mode.label.toLowerCase()}` : 'Mode de jeu non pris en compte' };
  }
  const champId = String(m.me.championId);
  const champ = team(run).find((c) => c.championId === champId);
  if (!champ) {
    const owned = run.champions.find((c) => c.championId === champId);
    const why = owned?.status === 'dead' ? 'Pokémon mort' : owned?.status === 'released' ? 'Pokémon relâché' : 'hors équipe';
    return { kind: 'rest', reason: `Partie de repos (${why})` };
  }
  if (champ.obedience <= 0) return { kind: 'disobey', champ, reason: 'Désobéissance : obéissance à 0' };
  return { kind: 'counted', champ };
}

function addStats(champ, me, durationSec, score) {
  const s = champ.stats;
  s.games++;
  me.win ? s.wins++ : s.losses++;
  s.kills += me.kills ?? 0;
  s.deaths += me.deaths ?? 0;
  s.assists += me.assists ?? 0;
  s.damage += me.damage ?? 0;
  s.cs += me.cs ?? 0;
  s.gold += me.gold ?? 0;
  s.timePlayed += durationSec ?? 0;
  s.scoreSum += score;
}

function baseEntry(m) {
  return {
    matchId: m.matchId,
    date: new Date(m.gameCreation).toISOString(),
    duration: m.gameDuration,
    queueId: m.queueId,
    championId: String(m.me.championId),
    win: !!m.me.win,
    kills: m.me.kills ?? 0,
    deaths: m.me.deaths ?? 0,
    assists: m.me.assists ?? 0,
  };
}

/** Partie ignorée / repos / désobéissance. */
export function applyUncountedMatch(run, m, cls, rules = RULES) {
  const entry = { ...baseEntry(m), counted: false, kind: cls.kind, reason: cls.reason };
  if (cls.kind === 'rest') {
    for (const c of team(run)) c.obedience = Math.min(rules.maxObedience, c.obedience + 1);
  }
  if (cls.kind === 'disobey') entry.champUid = cls.champ.uid;
  run.matches.push(entry);
  run.processedMatchIds.push(m.matchId);
  return entry;
}

function release(run, champ, reason, game) {
  champ.status = 'released';
  champ.released = { game, reason, at: new Date().toISOString() };
  log(run, 'release', { uid: champ.uid, championId: champ.championId, reason, game });
}

/**
 * Partie comptabilisée. killedChampionIds : champions achevés par le joueur dans cette partie.
 */
export function applyCountedGame(run, m, champ, killedChampionIds = [], rules = RULES) {
  const gameNumber = ++run.gamesPlayed;
  const stageBefore = run.stage;
  const step = stageBefore + 1; // l'étape jouée : elle ne change pas tant que la partie n'est pas gagnée
  const capture = isCaptureStep(step, rules);
  const killed = [...new Set(killedChampionIds.map(String))];
  const grade = gameScore(m);
  addStats(champ, m.me, m.gameDuration, grade.score);

  // Pokédex : tous les champions achevés, à chaque partie comptée
  const newInDex = killed.filter((id) => !run.pokedex.killed[id]);
  for (const id of killed) addKill(run, id, gameNumber);
  addSeen(run, m.participants, gameNumber);

  // Obéissance et négligence
  champ.obedience = Math.max(0, champ.obedience - 1);
  champ.neglect = 0;
  const others = team(run).filter((c) => c.uid !== champ.uid);
  for (const c of others) {
    c.obedience = Math.min(rules.maxObedience, c.obedience + 1);
    c.neglect++;
  }

  const entry = {
    ...baseEntry(m),
    counted: true,
    kind: 'counted',
    gameNumber,
    step,
    champUid: champ.uid,
    stage: stageBefore,
    score: grade.score,
    grade: grade.letter,
    largestMultiKill: m.me.largestMultiKill ?? 0,
    killed,
    newInDex,
    capture: capture ? { candidates: [], result: null, outcome: 'none', killed } : null,
    championDied: false,
    stageCleared: false,
    levelUp: null,
    herbGained: false,
    herbUsed: false,
    neglectReleased: [],
    badges: [],
  };

  // Compteurs de séries
  const ct = run.counters;
  ct.totalKills += entry.kills;
  ct.deathlessStreak = entry.deaths === 0 ? ct.deathlessStreak + 1 : 0;

  if (m.me.win) {
    run.stage++;
    entry.stageCleared = true;
    entry.rankBefore = rankOf(stageBefore, rules.tiers).label;
    entry.rankAfter = rankOf(run.stage, rules.tiers).label;
    ct.winStreak++;
    ct.bestWinStreak = Math.max(ct.bestWinStreak, ct.winStreak);
    // Montée de niveau et Herbe rappel
    const from = champ.level;
    champ.level++;
    entry.levelUp = { from, to: champ.level };
    if (champ.level % rules.herbEvery === 0 && !champ.herb) {
      champ.herb = true;
      entry.herbGained = true;
    }
    log(run, 'stage', { stage: run.stage, rank: entry.rankAfter, gameNumber });
  } else {
    ct.winStreak = 0;
    if (champ.herb) {
      champ.herb = false;
      champ.stats.herbsUsed++;
      ct.herbSaves++;
      entry.herbUsed = true;
      log(run, 'herb', { uid: champ.uid, championId: champ.championId, gameNumber });
    } else {
      champ.status = 'dead';
      champ.died = { game: gameNumber, matchId: m.matchId, at: entry.date, stage: stageBefore, level: champ.level };
      entry.championDied = true;
      log(run, 'death', { uid: champ.uid, championId: champ.championId, gameNumber });
    }
  }

  // Négligence : libération après N parties sans jouer
  for (const c of others) {
    if (c.status === 'team' && c.neglect >= rules.neglectLimit) {
      release(run, c, 'neglect', gameNumber);
      entry.neglectReleased.push(c.uid);
    }
  }

  if (capture && !m.me.win) {
    // Game de capture perdue : aucune capture, même si des champions ont été tués (ils restent dans le Pokédex).
    entry.capture.outcome = 'defeat';
  } else if (capture) {
    const owned = new Set(run.champions.map((c) => c.championId));
    const candidates = killed.filter((id) => !owned.has(id));
    entry.capture.candidates = candidates;
    if (candidates.length && run.stage < totalSteps(rules.tiers)) {
      entry.capture.outcome = 'pending';
      run.pendingCapture = { matchId: m.matchId, gameNumber, candidates, result: null };
    }
  }

  run.matches.push(entry);
  run.processedMatchIds.push(m.matchId);
  entry.badges = awardBadges({ run, entry, champ, rank: rankOf(run.stage, rules.tiers) });

  // Un seul champion capturable : pas de hasard, donc pas de roulette.
  const p = run.pendingCapture;
  if (p?.matchId === m.matchId && p.candidates.length === 1) {
    p.result = p.candidates[0];
    entry.capture.direct = true;
    if (team(run).length < rules.maxTeam) resolveCapture(run, {}, rules); // sinon : choix de qui relâcher
  }
  checkEnd(run, rules);
  return entry;
}

export function checkEnd(run, rules = RULES) {
  if (run.status !== 'active') return run;
  if (run.stage >= totalSteps(rules.tiers)) {
    run.pendingCapture = null;
    run.status = 'won';
    run.endedAt = new Date().toISOString();
    log(run, 'won');
  } else if (!run.pendingCapture && team(run).length === 0) {
    run.status = 'lost';
    run.endedAt = new Date().toISOString();
    log(run, 'lost');
  }
  return run;
}

/** Tire la roulette. Si l'équipe a de la place, le champion est ajouté immédiatement. */
export function spinCapture(run, rng = Math.random, rules = RULES) {
  const p = run.pendingCapture;
  if (!p) throw fail('Aucune capture en attente.');
  if (!p.result) p.result = p.candidates[Math.floor(rng() * p.candidates.length)];
  const full = team(run).length >= rules.maxTeam;
  if (!full) return resolveCapture(run, {}, rules);
  return { needsChoice: true, result: p.result, pendingCapture: p };
}

/** Résout une capture : ajout direct, remplacement (replaceUid) ou relâche (decline). */
export function resolveCapture(run, { replaceUid = null, decline = false } = {}, rules = RULES) {
  const p = run.pendingCapture;
  if (!p?.result) throw fail('Il faut d’abord lancer la roulette.');
  const entry = run.matches.find((e) => e.matchId === p.matchId);
  const full = team(run).length >= rules.maxTeam;
  let outcome;
  if (decline) {
    outcome = 'declined';
  } else if (full && !replaceUid) {
    throw fail('Équipe pleine : choisissez un Pokémon à relâcher ou refusez la capture.');
  } else {
    if (full) {
      const out = team(run).find((c) => c.uid === replaceUid);
      if (!out) throw fail('Pokémon à relâcher introuvable dans l’équipe.');
      release(run, out, 'replaced', p.gameNumber);
      outcome = 'replaced';
      if (entry) entry.capture.replacedUid = out.uid;
    } else outcome = 'added';
    const c = newChampion(p.result, { type: 'capture', game: p.gameNumber, matchId: p.matchId });
    run.champions.push(c);
    run.pokedex.obtained[p.result] ??= { via: 'capture', game: p.gameNumber };
    if (entry) entry.capture.newUid = c.uid;
    log(run, 'capture', { championId: p.result, gameNumber: p.gameNumber });
  }
  if (entry) Object.assign(entry.capture, { result: p.result, outcome });
  run.pendingCapture = null;
  const won = awardBadges({ run, entry: null, rank: rankOf(run.stage, rules.tiers) });
  if (entry) entry.badges.push(...won);
  checkEnd(run, rules);
  return { needsChoice: false, result: p.result, outcome, badges: won };
}

export function renameChampion(run, uid, nickname) {
  const c = run.champions.find((x) => x.uid === uid);
  if (!c) throw fail('Pokémon introuvable.');
  const clean = String(nickname ?? '').trim().slice(0, 24);
  c.nickname = clean || null;
  return c;
}

export function abandonRun(run) {
  if (['won', 'lost', 'abandoned'].includes(run.status)) return run;
  run.status = 'abandoned';
  run.endedAt = new Date().toISOString();
  run.pendingCapture = null;
  log(run, 'abandoned');
  return run;
}

/** Valeurs calculées ajoutées au run avant de l'envoyer à l'interface. */
export function withDerived(run) {
  const bs = badgeScore(run);
  run.derived = {
    badgeScore: bs,
    note: runScore(run, bs),
    dex: {
      seen: new Set([...Object.keys(run.pokedex.seen ?? {}), ...Object.keys(run.pokedex.killed), ...Object.keys(run.pokedex.obtained)]).size,
      killed: Object.keys(run.pokedex.killed).length,
      obtained: Object.keys(run.pokedex.obtained).length,
      captured: Object.values(run.pokedex.obtained).filter((o) => o.via === 'capture').length,
    },
  };
  return run;
}

/** Résumé utilisé par l'historique. */
export function summarize(run) {
  withDerived(run);
  const starter = run.champions.find((c) => c.acquired.type === 'starter');
  return {
    id: run.id,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    status: run.status,
    mode: run.mode,
    queueMode: run.queueMode,
    player: { gameName: run.player.gameName, tagLine: run.player.tagLine, platform: run.player.platform },
    stage: run.stage,
    rank: rankOf(run.stage),
    gamesPlayed: run.gamesPlayed,
    wins: run.matches.filter((m) => m.counted && m.win).length,
    starter: starter ? { championId: starter.championId, nickname: starter.nickname } : null,
    team: team(run).map((c) => ({ championId: c.championId, nickname: c.nickname, level: c.level })),
    deaths: run.champions.filter((c) => c.status === 'dead').length,
    captures: run.champions.filter((c) => c.acquired.type === 'capture').length,
    badgeCount: run.badges.length,
    ...run.derived,
  };
}

/** Pokédex cumulé sur tous les runs. */
export function globalPokedex(runs) {
  const seen = {};
  const killed = {};
  const obtained = {};
  for (const r of runs) {
    ensureRun(r);
    for (const [id, v] of Object.entries(r.pokedex.seen ?? {})) seen[id] = { count: (seen[id]?.count ?? 0) + v.count, runs: (seen[id]?.runs ?? 0) + 1 };
    for (const [id, k] of Object.entries(r.pokedex.killed)) killed[id] = { count: (killed[id]?.count ?? 0) + k.count, runs: (killed[id]?.runs ?? 0) + 1 };
    for (const [id, o] of Object.entries(r.pokedex.obtained)) obtained[id] = { via: obtained[id]?.via === 'capture' ? 'capture' : o.via, runs: (obtained[id]?.runs ?? 0) + 1 };
  }
  return { seen, killed, obtained, runs: runs.length };
}
