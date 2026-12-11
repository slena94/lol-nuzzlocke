// Application Express : API + front compilé. index.js la démarre, les tests l'utilisent directement.
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDDragon } from './ddragon.js';
import { createRiotClient, PLATFORMS } from './riot.js';
import { createMockProvider } from './mock.js';
import { createAuth, rateLimit, dbRateLimit } from './auth.js';
import { createMailer, resetEmail } from './mail.js';
import {
  RULES, QUEUE_MODES, createRun, chooseStarter, drawStarters, classifyMatch, applyCountedGame, applyUncountedMatch,
  spinCapture, resolveCapture, renameChampion, abandonRun, summarize, team, ensureRun, withDerived, globalPokedex, queuesFor,
} from './rules.js';
import { BADGE_CATEGORIES, publicBadges, maxBadgeScore } from './badges.js';
import { GRADES } from './scoring.js';
import { buildLeaderboards, CRITERIA } from './leaderboard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN_SYNC_INTERVAL_MS = 20_000;
const SYNC_BATCH = 8; // parties traitées par requête (le client enchaîne s'il en reste)

/**
 * cfg = { db, dataDir, apiKey, production, sessionSecret, adminEmails, allowSimulation, appUrl?, smtp?, mailer?, riotClient?, ddragonClient? }
 */
export function createApp(cfg) {
  const { db, production } = cfg;
  const ddragon = cfg.ddragonClient ?? createDDragon(cfg.dataDir);
  const mock = createMockProvider({ db });
  const riot = cfg.riotClient ?? (cfg.apiKey ? createRiotClient({ apiKey: cfg.apiKey, dataDir: cfg.dataDir, cache: !production }) : null);
  const providerFor = (run) => (run.mode === 'riot' ? riot : mock);
  const mailer = cfg.mailer ?? createMailer({ ...(cfg.smtp ?? {}), production });
  const auth = createAuth({ db, secret: cfg.sessionSecret, secureCookies: production, adminEmails: cfg.adminEmails, mailer });
  const appUrl = (req) => cfg.appUrl || `${req.protocol}://${req.get('host')}`;
  // Simulation : libre en local ; en ligne, réservée aux administrateurs (sauf ALLOW_SIMULATION=true).
  const canSimulate = (user) => !production || cfg.allowSimulation || auth.isAdmin(user);

  const app = express();
  if (production) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://ddragon.leagueoflegends.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          connectSrc: ["'self'"],
          ...(production ? {} : { upgradeInsecureRequests: null }),
        },
      },
      crossOriginEmbedderPolicy: false,
      hsts: production,
    }),
  );
  app.use(express.json({ limit: '20kb' }));

  // Protection CSRF : en ligne, les requêtes qui modifient quelque chose doivent venir du site lui-même.
  app.use('/api', (req, res, next) => {
    if (!production || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Origine refusée.' });
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60_000, max: 240, message: 'Trop de requêtes, ralentissez un peu.' }));
  app.use(auth.loadUser);

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
  const uid = (req) => req.user.id;

  /** Modifie un run de l'utilisateur : migration éventuelle, puis valeurs calculées. */
  const update = (req, fn) =>
    db.runs.update(req.params.id, uid(req), async (r) => {
      ensureRun(r);
      const out = await fn(r);
      withDerived(r);
      return out;
    });

  // ---------- Synchronisation ----------
  async function syncRun(run, max = SYNC_BATCH) {
    if (run.status !== 'active') return { processed: 0, remaining: 0 };
    if (run.pendingCapture) return { processed: 0, remaining: 0, waitingCapture: true };
    const provider = providerFor(run);
    if (!provider) throw bad('Aucune clé API Riot configurée sur le serveur.', 503);
    const ids = await provider.listMatchIds(run.player, Date.parse(run.startedAt));
    const done = new Set(run.processedMatchIds);
    const todo = ids.filter((id) => !done.has(id));
    let processed = 0;
    for (const id of todo) {
      const m = await provider.getMatch(run.player, id);
      processed++;
      if (!m) {
        run.processedMatchIds.push(id);
        continue;
      }
      const cls = classifyMatch(run, m);
      if (cls.kind === 'counted') {
        const killed = await provider.getKilledChampions(run.player, m);
        applyCountedGame(run, m, cls.champ, killed);
      } else {
        applyUncountedMatch(run, m, cls);
      }
      if (run.pendingCapture || run.status !== 'active' || processed >= max) break;
    }
    run.lastSyncAt = new Date().toISOString();
    run.lastSyncRemaining = todo.length - processed;
    return { processed, remaining: todo.length - processed, waitingCapture: !!run.pendingCapture };
  }

  // ---------- Public ----------
  app.get('/api/health', wrap(async (req, res) => {
    await db.client.execute('SELECT 1');
    res.json({ ok: true });
  }));

  app.get('/api/config', (req, res) => {
    res.json({
      riotEnabled: !!riot,
      canonicalHost: cfg.canonicalHost ?? null,
      inviteRequired: true,
      mailEnabled: auth.mailEnabled,
      platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, v]) => [k, v.label])),
      rules: RULES,
      badges: publicBadges(),
      badgeCategories: BADGE_CATEGORIES,
      maxBadgeScore,
      grades: GRADES,
    });
  });

  app.get('/api/champions', wrap(async (req, res) => res.json(await ddragon.load())));

  // ---------- Comptes ----------
  const authLimit = dbRateLimit(db, { name: 'auth', windowMs: 15 * 60_000, max: 20 });
  const recoverLimit = dbRateLimit(db, { name: 'recover', windowMs: 60 * 60_000, max: 10 });
  const forgotLimit = dbRateLimit(db, { name: 'forgot', windowMs: 60 * 60_000, max: 5, message: 'Trop de demandes de réinitialisation, réessayez dans une heure.' });
  const me = (u) => ({ ...auth.publicUser(u), canSimulate: canSimulate(u) });

  app.post('/api/auth/register', authLimit, wrap(async (req, res) => {
    const { user, recoveryCode } = await auth.register(req.body ?? {});
    auth.setSession(res, user);
    res.status(201).json({ ...me(user), recoveryCode });
  }));

  // Mot de passe oublié — 1) lien par e-mail
  app.post('/api/auth/forgot', forgotLimit, wrap(async (req, res) => {
    await auth.requestReset(req.body ?? {}, appUrl(req), resetEmail);
    res.json({ ok: true }); // même réponse que l'adresse existe ou non
  }));

  app.post('/api/auth/reset', authLimit, wrap(async (req, res) => {
    const user = await auth.resetWithToken(req.body ?? {});
    auth.setSession(res, user);
    res.json(me(user));
  }));

  // Mot de passe oublié — 2) code de secours (aucun e-mail nécessaire)
  app.post('/api/auth/recover', recoverLimit, wrap(async (req, res) => {
    const { user, recoveryCode } = await auth.recoverWithCode(req.body ?? {});
    auth.setSession(res, user);
    res.json({ ...me(user), recoveryCode });
  }));

  app.post('/api/auth/recovery-code', auth.requireUser, authLimit, wrap(async (req, res) => {
    res.json({ recoveryCode: await auth.regenerateRecovery(req.user, req.body ?? {}) });
  }));

  // Administration : code d'invitation
  app.get('/api/admin/invite', auth.requireUser, auth.requireAdmin, wrap(async (req, res) => res.json({ code: await auth.getInviteCode() })));
  app.put('/api/admin/invite', auth.requireUser, auth.requireAdmin, wrap(async (req, res) => res.json({ code: await auth.setInviteCode(req.body?.code) })));

  app.post('/api/auth/login', authLimit, wrap(async (req, res) => {
    const user = await auth.login(req.body ?? {});
    auth.setSession(res, user);
    res.json(me(user));
  }));

  app.post('/api/auth/logout', (req, res) => {
    auth.clearSession(res);
    res.status(204).end();
  });

  app.get('/api/auth/me', auth.requireUser, (req, res) => res.json(me(req.user)));

  app.patch('/api/auth/me', auth.requireUser, wrap(async (req, res) => res.json(me(await auth.updateProfile(req.user, req.body ?? {})))));

  app.post('/api/auth/password', auth.requireUser, authLimit, wrap(async (req, res) => {
    const user = await auth.changePassword(req.user, req.body ?? {});
    auth.setSession(res, user); // les autres appareils sont déconnectés
    res.json(me(user));
  }));

  app.delete('/api/auth/me', auth.requireUser, authLimit, wrap(async (req, res) => {
    await auth.deleteAccount(req.user, req.body ?? {});
    auth.clearSession(res);
    res.status(204).end();
  }));

  // ---------- Runs (toujours ceux de l'utilisateur connecté) ----------
  app.use('/api/runs', auth.requireUser);
  app.use('/api/pokedex', auth.requireUser);
  app.use('/api/leaderboard', auth.requireUser);

  // Classements : top 10 de mes runs, ou top 10 de tous les joueurs (runs réels uniquement)
  app.get('/api/leaderboard', wrap(async (req, res) => {
    const scope = req.query.scope === 'global' ? 'global' : 'me';
    const rows = await db.runs.listForLeaderboard(scope === 'me' ? uid(req) : null);
    res.json({
      scope,
      criteria: Object.fromEntries(Object.entries(CRITERIA).map(([k, c]) => [k, c.label])),
      boards: buildLeaderboards(rows, { scope, viewerId: uid(req) }),
    });
  }));

  app.get('/api/runs', wrap(async (req, res) => res.json((await db.runs.list(uid(req))).map((r) => summarize(ensureRun(r))))));

  app.get('/api/pokedex', wrap(async (req, res) => res.json(globalPokedex(await db.runs.list(uid(req))))));

  app.post('/api/runs', rateLimit({ windowMs: 60_000, max: 10, key: (req) => req.user.id }), wrap(async (req, res) => {
    const { gameName, tagLine, platform = 'EUW', queueMode = 'ranked' } = req.body ?? {};
    const wantsMock = req.body?.mode === 'mock' || !riot;
    if (wantsMock && !canSimulate(req.user)) throw bad('Le mode simulation n’est pas disponible sur ce site.', 403);
    const mode = wantsMock ? 'mock' : 'riot';
    if (!String(gameName ?? '').trim() || !String(tagLine ?? '').trim()) throw bad('Indiquez votre Riot ID (nom#tag).');
    if (String(gameName).length > 32 || String(tagLine).length > 8) throw bad('Riot ID invalide.');
    if (!PLATFORMS[platform]) throw bad('Serveur inconnu.');
    if (!QUEUE_MODES[queueMode]) throw bad('Mode de jeu inconnu (normal ou ranked).');
    const account = await providerFor({ mode }).getAccount(String(gameName).trim(), String(tagLine).trim().replace(/^#/, ''), platform);
    const dd = await ddragon.load();
    const run = createRun({
      mode,
      queueMode,
      player: { gameName: account.gameName, tagLine: account.tagLine, puuid: account.puuid, platform },
      starterChoices: drawStarters(Object.keys(dd.champions)),
    });
    await db.runs.insert(run, uid(req));
    res.status(201).json(withDerived(run));
  }));

  app.get('/api/runs/:id', wrap(async (req, res) => {
    const run = await db.runs.get(req.params.id, uid(req));
    if (!run) throw bad('Run introuvable.', 404);
    res.json(withDerived(ensureRun(run)));
  }));

  app.delete('/api/runs/:id', wrap(async (req, res) => {
    await db.runs.remove(req.params.id, uid(req));
    res.status(204).end();
  }));

  app.post('/api/runs/:id/starter', wrap(async (req, res) => {
    res.json(await update(req, (run) => chooseStarter(run, req.body?.championId)));
  }));

  app.post('/api/runs/:id/sync', rateLimit({ windowMs: 60_000, max: 12, key: (req) => req.user.id }), wrap(async (req, res) => {
    let sync;
    const run = await update(req, async (r) => {
      // Évite de solliciter l'API Riot (partagée par tous les joueurs) plusieurs fois de suite.
      const finished = !r.lastSyncRemaining; // une synchro découpée en plusieurs requêtes n'est pas freinée
      if (r.mode === 'riot' && finished && r.lastSyncAt && Date.now() - Date.parse(r.lastSyncAt) < MIN_SYNC_INTERVAL_MS) {
        sync = { processed: 0, remaining: 0, throttled: true };
      } else sync = await syncRun(r);
      return r;
    });
    res.json({ run, sync });
  }));

  app.post('/api/runs/:id/capture/spin', wrap(async (req, res) => {
    let spin;
    const run = await update(req, (r) => {
      spin = spinCapture(r);
      return r;
    });
    res.json({ run, spin });
  }));

  app.post('/api/runs/:id/capture/resolve', wrap(async (req, res) => {
    const { replaceUid, decline } = req.body ?? {};
    let result;
    const run = await update(req, (r) => {
      result = resolveCapture(r, { replaceUid, decline: !!decline });
      return r;
    });
    res.json({ run, result });
  }));

  app.patch('/api/runs/:id/champions/:uid', wrap(async (req, res) => {
    const run = await update(req, (r) => {
      renameChampion(r, req.params.uid, req.body?.nickname);
      return r;
    });
    res.json(run);
  }));

  app.post('/api/runs/:id/abandon', wrap(async (req, res) => {
    res.json(await update(req, (r) => abandonRun(r)));
  }));

  // Mode simulation : crée une fausse partie puis synchronise.
  app.post('/api/runs/:id/simulate', wrap(async (req, res) => {
    if (!canSimulate(req.user)) throw bad('Le mode simulation n’est pas disponible sur ce site.', 403);
    const dd = await ddragon.load();
    let sync;
    const run = await update(req, async (r) => {
      if (r.mode !== 'mock') throw bad('La simulation est réservée aux runs en mode simulation.');
      if (r.status !== 'active') throw bad('Ce run est terminé.');
      if (r.pendingCapture) throw bad('Résolvez d’abord la capture en attente.');
      const { championId, win, kills, remake } = req.body ?? {};
      const champ = championId ?? team(r)[0]?.championId;
      await mock.addMatch(r.player, { championId: champ, win: !!win, kills, remake, queueId: queuesFor(r)[0], allChampionIds: Object.keys(dd.champions) });
      sync = await syncRun(r);
      return r;
    });
    res.json({ run, sync });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Route inconnue.' }));

  // Front compilé (npm run build)
  const dist = path.join(ROOT, 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Requête invalide.' });
    const status = err.status ?? 500;
    if (status >= 500 && !err.status) console.error(err); // erreurs inattendues seulement
    res.status(status).json({ error: status >= 500 && production && !err.status ? 'Erreur serveur.' : err.message ?? 'Erreur serveur' });
  });

  return { app, riot };
}
