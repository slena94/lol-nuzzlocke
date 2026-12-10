// Point d'entrée Vercel : toutes les requêtes /api/* arrivent ici (voir vercel.json).
// L'application est créée une seule fois par instance, puis réutilisée entre les requêtes.
import { loadConfig, seedInviteCode, describeStartupError } from '../server/config.js';
import { createDb } from '../server/db.js';
import { createApp } from '../server/app.js';

let appPromise;

async function init() {
  const cfg = loadConfig();
  if (process.env.VERCEL && cfg.databaseUrl.startsWith('file:')) {
    throw new Error('DATABASE_URL doit pointer vers une base Turso (libsql://…) sur Vercel.');
  }
  const db = await createDb({ url: cfg.databaseUrl, authToken: cfg.databaseAuthToken });
  await seedInviteCode(db, cfg);
  return createApp({ ...cfg, db }).app;
}

export default async function handler(req, res) {
  try {
    appPromise ??= init();
    const app = await appPromise;
    return app(req, res);
  } catch (e) {
    appPromise = undefined; // nouvel essai à la prochaine requête
    console.error('[démarrage]', e);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: `Le serveur est mal configuré. ${describeStartupError(e)}` }));
  }
}
