// Lecture et vérification des variables d'environnement.
import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

/** Code d'invitation initial : écrit en base au premier démarrage, ensuite modifiable depuis « Mon compte ». */
export async function seedInviteCode(db, cfg) {
  if (await db.settings.get('invite_code')) return;
  if (!cfg.inviteCode) {
    if (cfg.production) console.warn('[invitation] Aucun code d’invitation : définissez INVITE_CODE, sinon personne ne peut créer de compte.');
    return;
  }
  if (cfg.inviteCode.length < 6) throw new Error('INVITE_CODE doit faire au moins 6 caractères.');
  await db.settings.set('invite_code', cfg.inviteCode);
  if (!cfg.production) console.log(`[invitation] Code d’invitation local : ${cfg.inviteCode}`);
}

export function loadConfig() {
  const production = env.NODE_ENV === 'production';
  // Sur Vercel, seul /tmp est inscriptible (cache Data Dragon) ; les données sont dans Turso.
  const dataDir = env.VERCEL ? '/tmp/nuzlocke' : path.resolve(ROOT, env.DATA_DIR ?? 'data');

  let sessionSecret = env.SESSION_SECRET?.trim();
  if (!sessionSecret) {
    if (production) throw new Error('SESSION_SECRET manquant : générez-en un avec « npm run secret » et ajoutez-le aux variables d’environnement.');
    sessionSecret = crypto.createHash('sha256').update(`dev-${dataDir}`).digest('hex'); // stable en local, jamais en ligne
  }

  return {
    production,
    port: Number(env.PORT ?? (production ? 8000 : 3001)),
    dataDir,
    databaseUrl: env.DATABASE_URL?.trim() || `file:${path.join(dataDir, 'nuzlocke.db')}`,
    databaseAuthToken: env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    apiKey: env.RIOT_API_KEY?.trim() || null,
    sessionSecret,
    inviteCode: env.INVITE_CODE?.trim() || (production ? null : 'nuzlocke-dev'),
    adminEmails: (env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
    allowSimulation: env.ALLOW_SIMULATION === 'true',
    appUrl: env.APP_URL?.trim().replace(/\/$/, '') || null,
    smtp: { host: env.SMTP_HOST?.trim(), port: env.SMTP_PORT, user: env.SMTP_USER?.trim(), pass: env.SMTP_PASS, from: env.MAIL_FROM?.trim() },
  };
}
