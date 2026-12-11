import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES, isCaptureStep, nextCaptureStep, createRun, chooseStarter, classifyMatch, applyCountedGame, applyUncountedMatch,
  spinCapture, resolveCapture, team, renameChampion, newChampion, rankOf, totalSteps, ensureRun, withDerived, globalPokedex,
} from './rules.js';
import { killedFromTimeline, normalizeMatch } from './riot.js';
import { gameScore } from './scoring.js';
import { badgeScore } from './badges.js';

let n = 0;
const match = (championId, win, extra = {}) => ({
  matchId: `M${++n}`, gameCreation: Date.now(), gameDuration: 1800, queueId: 420, remake: false, teamKills: 20, teamDamage: 60000,
  me: { championId: String(championId), win, kills: 3, deaths: 2, assists: 5, damage: 12000, cs: 180, gold: 9000, largestMultiKill: 1 },
  ...extra,
});
const play = (run, m, killed = []) => {
  const cls = classifyMatch(run, m);
  return cls.kind === 'counted' ? applyCountedGame(run, m, cls.champ, killed) : applyUncountedMatch(run, m, cls);
};
const fresh = () => chooseStarter(createRun({ mode: 'mock', player: {}, starterChoices: ['1', '2', '3'] }), '1');

test('étapes de capture : 1 à 5, puis une sur 4 (début de chaque palier)', () => {
  const caps = Array.from({ length: 25 }, (_, i) => i + 1).filter((st) => isCaptureStep(st));
  assert.deepEqual(caps, [1, 2, 3, 4, 5, 9, 13, 17, 21, 25]);
  // étape 9 = Argent 4, 13 = Or 4 : première division d'un palier
  assert.equal(rankOf(8).label, 'Argent 4');
  assert.equal(rankOf(12).label, 'Or 4');
  assert.equal(nextCaptureStep(6), 9);
});

test('défaite en game de capture : la partie suivante est encore une game de capture', () => {
  const run = fresh();
  run.champions.push(newChampion('2', { type: 'capture', game: 0 }), newChampion('3', { type: 'capture', game: 0 }));
  const e1 = play(run, match(1, false), ['9']); // étape 1, perdue
  assert.equal(e1.step, 1);
  assert.equal(e1.capture.outcome, 'defeat');
  const e2 = play(run, match(2, true), ['9']); // toujours l'étape 1 : capture possible
  assert.equal(e2.step, 1);
  assert.ok(e2.capture);
  assert.equal(e2.capture.outcome, 'added');
  assert.equal(run.stage, 1);
});

test('hors étape de capture, les défaites ne font pas apparaître de capture', () => {
  const run = fresh();
  run.stage = 5; // étape 6 : pas de capture
  for (const id of ['2', '3', '4']) run.champions.push(newChampion(id, { type: 'capture', game: 0 }));
  const lose = play(run, match(2, false), ['50']);
  assert.equal(lose.step, 6);
  assert.equal(lose.capture, null);
  run.stage = 8; // étape 9 = Argent 4 : capture
  const win = play(run, match(3, true), ['51']);
  assert.equal(win.step, 9);
  assert.ok(win.capture);
});

test('starter : uniquement parmi les 3 tirés', () => {
  const run = createRun({ mode: 'mock', player: {}, starterChoices: ['1', '2', '3'] });
  assert.throws(() => chooseStarter(run, '99'));
  chooseStarter(run, '2');
  assert.equal(run.status, 'active');
  assert.equal(team(run)[0].championId, '2');
  assert.equal(team(run)[0].obedience, 5);
});

test('victoire = étape suivante, défaite = champion mort et run perdu', () => {
  const run = fresh();
  play(run, match(1, true));
  assert.equal(run.stage, 1);
  play(run, match(1, false));
  assert.equal(run.stage, 1);
  assert.equal(run.champions[0].status, 'dead');
  assert.equal(run.status, 'lost');
});

test('obéissance : -1 pour le joué, +1 (max 5) pour les autres', () => {
  const run = fresh();
  run.champions.push(newChampion('2', { type: 'capture', game: 0 }));
  play(run, match(1, true));
  play(run, match(1, true));
  assert.equal(run.champions[0].obedience, 3);
  assert.equal(run.champions[1].obedience, 5);
  play(run, match(2, true));
  assert.equal(run.champions[0].obedience, 4);
  assert.equal(run.champions[1].obedience, 4);
});

test('obéissance à 0 : la partie est ignorée (désobéissance)', () => {
  const run = fresh();
  run.champions[0].obedience = 0;
  const e = play(run, match(1, false));
  assert.equal(e.kind, 'disobey');
  assert.equal(run.gamesPlayed, 0);
  assert.equal(run.champions[0].status, 'team');
});

test('partie hors équipe = repos : +1 obéissance, non comptée', () => {
  const run = fresh();
  run.champions[0].obedience = 2;
  const e = play(run, match(50, false));
  assert.equal(e.kind, 'rest');
  assert.equal(run.champions[0].obedience, 3);
  assert.equal(run.gamesPlayed, 0);
});

test('capture : roulette parmi les champions tués non possédés', () => {
  const run = fresh();
  play(run, match(1, true), ['1', '7', '8', '7']);
  assert.deepEqual(run.pendingCapture.candidates, ['7', '8']);
  const res = spinCapture(run, () => 0.99);
  assert.equal(res.result, '8');
  assert.equal(run.pendingCapture, null);
  assert.equal(team(run).length, 2);
  assert.equal(run.matches[0].capture.outcome, 'added');
});

test('pas de capture hors games de capture', () => {
  const run = fresh();
  for (let i = 0; i < 5; i++) {
    play(run, match(1, true), []);
    run.champions[0].obedience = 5;
  }
  play(run, match(1, true), ['9']);
  assert.equal(run.pendingCapture, null);
  assert.equal(run.matches.at(-1).capture, null);
});

test('équipe pleine : remplacer ou relâcher', () => {
  const run = fresh();
  for (const id of ['2', '3', '4', '5', '6']) run.champions.push(newChampion(id, { type: 'capture', game: 0 }));
  play(run, match(1, true), ['9']);
  const r = spinCapture(run);
  assert.equal(r.needsChoice, true);
  assert.throws(() => resolveCapture(run, {}));
  const out = team(run)[3].uid;
  resolveCapture(run, { replaceUid: out });
  assert.equal(team(run).length, 6);
  assert.equal(run.champions.find((c) => c.uid === out).status, 'released');
  assert.ok(team(run).some((c) => c.championId === '9'));
});

test('game de capture perdue : aucune capture, même avec des kills', () => {
  const run = fresh();
  run.champions.push(newChampion('2', { type: 'capture', game: 0 }));
  const e = play(run, match(1, false), ['9', '10']);
  assert.equal(run.pendingCapture, null);
  assert.equal(e.capture.outcome, 'defeat');
  assert.deepEqual(e.capture.candidates, []);
  assert.equal(team(run).length, 1); // le champion joué est mort, personne n'arrive
  assert.ok(run.pokedex.killed['9'] && run.pokedex.killed['10']); // mais les kills comptent au Pokédex
});

test('défaite fatale en game de capture : le run est perdu (pas de sauvetage par capture)', () => {
  const run = fresh();
  play(run, match(1, false), ['9']);
  assert.equal(run.status, 'lost');
  assert.equal(run.pendingCapture, null);
});

test('défaite sauvée par une Herbe rappel en game de capture : toujours pas de capture', () => {
  const run = fresh();
  run.champions[0].herb = true;
  const e = play(run, match(1, false), ['9']);
  assert.equal(e.herbUsed, true);
  assert.equal(e.capture.outcome, 'defeat');
  assert.equal(team(run).length, 1);
});

test('un seul champion capturable : ajouté directement, sans roulette', () => {
  const run = fresh();
  const e = play(run, match(1, true), ['9', '1']); // '1' = déjà possédé, donc un seul candidat
  assert.equal(run.pendingCapture, null);
  assert.equal(e.capture.direct, true);
  assert.equal(e.capture.outcome, 'added');
  assert.deepEqual(team(run).map((c) => c.championId), ['1', '9']);
});

test('un seul champion capturable mais équipe pleine : le choix reste demandé', () => {
  const run = fresh();
  for (const id of ['2', '3', '4', '5', '6']) run.champions.push(newChampion(id, { type: 'capture', game: 0 }));
  const e = play(run, match(1, true), ['9']);
  assert.equal(e.capture.direct, true);
  assert.equal(run.pendingCapture.result, '9');
  const r = spinCapture(run);
  assert.equal(r.needsChoice, true);
  resolveCapture(run, { decline: true });
  assert.equal(run.pendingCapture, null);
  assert.equal(e.capture.outcome, 'declined');
});

test('rangs : 4 victoires par palier, Fer 4 → Fer 1 → Bronze 4', () => {
  const labels = Array.from({ length: 9 }, (_, i) => rankOf(i).label);
  assert.deepEqual(labels, ['Fer 4', 'Fer 3', 'Fer 2', 'Fer 1', 'Bronze 4', 'Bronze 3', 'Bronze 2', 'Bronze 1', 'Argent 4']);
  assert.equal(rankOf(35).label, 'Grand Maître 1');
  assert.equal(rankOf(36).label, 'Challenger');
  assert.equal(rankOf(50).extraWins, 14);
  assert.equal(totalSteps(), Infinity);
});

test('victoire = une division, Challenger sans fin', () => {
  const run = fresh();
  play(run, match(1, true));
  assert.equal(rankOf(run.stage).label, 'Fer 3');
  assert.equal(run.matches[0].rankAfter, 'Fer 3');
  run.stage = 200;
  run.champions[0].obedience = 5;
  play(run, match(1, true));
  assert.equal(run.status, 'active');
  assert.equal(rankOf(run.stage).name, 'Challenger');
});

test('renommer un champion', () => {
  const run = fresh();
  renameChampion(run, run.champions[0].uid, '  Bébert  ');
  assert.equal(run.champions[0].nickname, 'Bébert');
});

test('API Riot : normalisation et kills via la timeline', () => {
  const raw = {
    metadata: { matchId: 'EUW1_1' },
    info: {
      gameCreation: 1, gameDuration: 1500, gameEndTimestamp: 2, queueId: 420,
      participants: Array.from({ length: 10 }, (_, i) => ({
        participantId: i + 1, puuid: i === 0 ? 'me' : `p${i}`, championId: 100 + i, win: i < 5,
        kills: 0, deaths: 0, assists: 0, totalDamageDealtToChampions: 0, totalMinionsKilled: 10, neutralMinionsKilled: 2, goldEarned: 0,
      })),
    },
  };
  const m = normalizeMatch(raw, 'me');
  assert.equal(m.me.championId, '100');
  assert.equal(m.me.cs, 12);
  const tl = { info: { frames: [{ events: [
    { type: 'CHAMPION_KILL', killerId: 1, victimId: 7 },
    { type: 'CHAMPION_KILL', killerId: 2, victimId: 8 },
    { type: 'CHAMPION_KILL', killerId: 1, victimId: 7 },
    { type: 'CHAMPION_KILL', killerId: 1, victimId: 9 },
  ] }] } };
  assert.deepEqual(killedFromTimeline(tl, m), ['106', '108']);
});

test('niveau +1 par victoire, Herbe rappel au niveau 5 (non cumulable)', () => {
  const run = fresh();
  const c = run.champions[0];
  for (let i = 0; i < 4; i++) {
    c.obedience = 5;
    play(run, match(1, true));
  }
  assert.equal(c.level, 5);
  assert.equal(c.herb, true);
  assert.equal(run.matches.at(-1).herbGained, true);
  c.level = 9; c.obedience = 5;
  play(run, match(1, true)); // niveau 10, herbe déjà en réserve
  assert.equal(c.level, 10);
  assert.equal(run.matches.at(-1).herbGained, false);
});

test('Herbe rappel : survit une fois à une défaite', () => {
  const run = fresh();
  const c = run.champions[0];
  c.herb = true;
  const e = play(run, match(1, false));
  assert.equal(e.herbUsed, true);
  assert.equal(c.status, 'team');
  assert.equal(c.herb, false);
  assert.equal(run.status, 'active');
  assert.equal(run.stage, 0);
  play(run, match(1, false));
  assert.equal(c.status, 'dead');
});

test('négligence : +1 par partie sans jouer, libéré à 10', () => {
  const run = fresh();
  const lazy = newChampion('2', { type: 'capture', game: 0 });
  run.champions.push(lazy);
  for (let i = 0; i < 9; i++) {
    run.champions[0].obedience = 5;
    play(run, match(1, true));
  }
  assert.equal(lazy.neglect, 9);
  assert.equal(lazy.status, 'team');
  run.champions[0].obedience = 5;
  const e = play(run, match(1, true));
  assert.equal(lazy.status, 'released');
  assert.equal(lazy.released.reason, 'neglect');
  assert.deepEqual(e.neglectReleased, [lazy.uid]);
  assert.equal(run.champions[0].neglect, 0);
});

test('jouer remet la négligence à 0', () => {
  const run = fresh();
  const other = newChampion('2', { type: 'capture', game: 0 });
  run.champions.push(other);
  play(run, match(1, true));
  play(run, match(1, true));
  assert.equal(other.neglect, 2);
  play(run, match(2, true));
  assert.equal(other.neglect, 0);
  assert.equal(run.champions[0].neglect, 1);
});

test('mode de jeu : normal ignore les classées et inversement', () => {
  const normal = chooseStarter(createRun({ mode: 'mock', player: {}, starterChoices: ['1'], queueMode: 'normal' }), '1');
  assert.equal(classifyMatch(normal, match(1, true, { queueId: 420 })).kind, 'ignored');
  assert.equal(classifyMatch(normal, match(1, true, { queueId: 400 })).kind, 'counted');
  const ranked = fresh();
  assert.equal(classifyMatch(ranked, match(1, true, { queueId: 400 })).kind, 'ignored');
  assert.equal(classifyMatch(ranked, match(1, true, { queueId: 440 })).kind, 'counted');
});

test('Pokédex : champions tués à chaque partie, obtenus (starter + captures)', () => {
  const run = fresh();
  for (let i = 0; i < 6; i++) {
    run.champions[0].obedience = 5;
    play(run, match(1, true), [String(100 + i), '200']);
    if (run.pendingCapture) spinCapture(run, () => 0);
  }
  assert.equal(run.pokedex.killed['200'].count, 6);
  assert.ok(run.pokedex.killed['105']); // partie 6, hors capture : comptée quand même
  assert.equal(run.pokedex.obtained['1'].via, 'starter');
  withDerived(run);
  assert.equal(run.derived.dex.killed, 7);
  assert.ok(run.derived.dex.captured >= 1);
});

test('badges : attribués une seule fois, avec des points', () => {
  const run = fresh();
  const e = play(run, match(1, true, { me: { championId: '1', win: true, kills: 12, deaths: 0, assists: 4, damage: 30000, cs: 260, gold: 15000, largestMultiKill: 5 } }));
  for (const id of ['first_win', 'clean_win', 'kills_10', 'triple', 'quadra', 'penta']) assert.ok(e.badges.includes(id), id);
  const before = run.badges.length;
  run.champions[0].obedience = 5;
  play(run, match(1, true));
  assert.equal(run.badges.filter((b) => b.id === 'first_win').length, 1);
  assert.ok(run.badges.length >= before);
  assert.ok(badgeScore(run) >= 100);
});

test('note de partie et note de run', () => {
  const good = gameScore(match(1, true, { me: { championId: '1', win: true, kills: 12, deaths: 1, assists: 10, damage: 25000, cs: 280, gold: 0 } }));
  const bad = gameScore(match(1, false, { me: { championId: '1', win: false, kills: 0, deaths: 9, assists: 1, damage: 3000, cs: 60, gold: 0 } }));
  assert.ok(good.score > 85 && ['S', 'S+'].includes(good.letter));
  assert.equal(bad.letter, 'D');
  const run = fresh();
  play(run, match(1, true));
  withDerived(run);
  assert.ok(run.derived.note.score > 0);
  assert.ok(run.derived.note.letter);
});

test('migration d’un ancien run', () => {
  const old = fresh();
  delete old.version; delete old.pokedex; delete old.badges; delete old.counters; delete old.queueMode;
  for (const c of old.champions) { delete c.level; delete c.herb; delete c.neglect; }
  old.champions[0].stats.wins = 3;
  ensureRun(old);
  assert.equal(old.champions[0].level, 4);
  assert.equal(old.queueMode, null);
  assert.ok(old.pokedex.obtained['1']);
  assert.equal(classifyMatch(old, match(1, true, { queueId: 700 })).kind, 'counted');
});

test('Pokédex global sur plusieurs runs', () => {
  const a = fresh(); const b = fresh();
  play(a, match(1, true), ['9']); play(b, match(1, true), ['9']);
  const g = globalPokedex([a, b]);
  assert.equal(g.killed['9'].runs, 2);
});

test('Pokédex : champions vus = tous ceux rencontrés en partie comptée', () => {
  const run = fresh();
  play(run, match(1, true, { participants: { 1: '1', 2: '20', 3: '21', 6: '30', 7: '31' } }), ['30']);
  assert.deepEqual(Object.keys(run.pokedex.seen).sort(), ['1', '20', '21', '30', '31']);
  assert.ok(run.pokedex.killed['30']);
  assert.ok(!run.pokedex.killed['31']);
  withDerived(run);
  assert.equal(run.derived.dex.seen, 5);
  // partie de repos : pas de « vus »
  play(run, match(99, true, { participants: { 1: '99', 6: '77' } }));
  assert.ok(!run.pokedex.seen['77']);
  assert.ok(globalPokedex([run]).seen['31']);
});

test('ancien run sans « vus » : migré sans erreur', () => {
  const run = fresh();
  delete run.pokedex.seen;
  ensureRun(run);
  assert.deepEqual(run.pokedex.seen, {});
});

test('erreurs de démarrage : message clair, sans secret', async () => {
  const { describeStartupError: d } = await import('./config.js');
  assert.match(d(new Error('SESSION_SECRET manquant : …')), /SESSION_SECRET/);
  assert.match(d(new Error('INVITE_CODE doit faire au moins 6 caractères.')), /INVITE_CODE/);
  assert.match(d(Object.assign(new Error("URL_INVALID: The URL 'x' is not in a valid format"), { code: 'URL_INVALID' })), /DATABASE_URL est mal formée/);
  assert.match(d(Object.assign(new TypeError('Invalid URL'), { code: 'ERR_INVALID_URL' })), /DATABASE_URL est mal formée/);
  assert.match(d(Object.assign(new Error('Server returned HTTP status 401'), { code: 'SERVER_ERROR' })), /DATABASE_AUTH_TOKEN/);
  assert.match(d(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND x.turso.io' } })), /introuvable/);
  assert.match(d(new Error('boum')), /journaux/);
  const secret = 'eyJhbGciOi-super-secret';
  assert.ok(!d(new Error(`Server returned HTTP status 401 for token ${secret}`)).includes(secret));
});

test('adresse officielle : APP_URL, sinon domaine de production Vercel, rien en local', async () => {
  const { loadConfig } = await import('./config.js');
  const keep = { ...process.env };
  try {
    for (const k of ['APP_URL', 'VERCEL', 'VERCEL_PROJECT_PRODUCTION_URL']) delete process.env[k];
    assert.equal(loadConfig().canonicalHost, null);
    Object.assign(process.env, { VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'lol-nuzzlocke.vercel.app' });
    assert.equal(loadConfig().canonicalHost, 'lol-nuzzlocke.vercel.app');
    process.env.APP_URL = 'https://nuzlocke.exemple.fr/';
    assert.equal(loadConfig().canonicalHost, 'nuzlocke.exemple.fr');
  } finally {
    for (const k of ['APP_URL', 'VERCEL', 'VERCEL_PROJECT_PRODUCTION_URL']) delete process.env[k];
    Object.assign(process.env, keep);
  }
});
