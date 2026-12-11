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

function canonicalHostFrom(env) {
  if (env.APP_URL?.trim()) {
    try {
      return new URL(env.APP_URL.trim()).host;
    } catch {}
  }
  return env.VERCEL ? env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || null : null;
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
    // Adresse officielle du site. Une version ouverte ailleurs (ancienne adresse de déploiement Vercel,
    // adresse de branche…) redirige vers celle-ci, pour que tout le monde joue sur la dernière version.
    canonicalHost: canonicalHostFrom(env),
    smtp: { host: env.SMTP_HOST?.trim(), port: env.SMTP_PORT, user: env.SMTP_USER?.trim(), pass: env.SMTP_PASS, from: env.MAIL_FROM?.trim() },
  };
}

/**
 * Traduit une erreur de démarrage en message clair pour l'administrateur.
 * Indique la variable en cause, jamais sa valeur.
 */
export function describeStartupError(e) {
  const msg = `${e?.message ?? ''} ${e?.cause?.message ?? ''}`;
  const code = e?.code ?? e?.cause?.code ?? '';
  if (/SESSION_SECRET/.test(msg)) return 'SESSION_SECRET est absent ou trop court (32 caractères minimum, générez-le avec « npm run secret »).';
  if (/INVITE_CODE/.test(msg)) return 'INVITE_CODE est trop court (6 caractères minimum).';
  if (/DATABASE_URL doit pointer/.test(msg)) return 'DATABASE_URL est absent : renseignez l’URL de votre base Turso (libsql://…).';
  if (code === 'URL_INVALID' || code === 'ERR_INVALID_URL' || /Invalid URL|URL_INVALID/.test(msg))
    return 'DATABASE_URL est mal formée : elle doit ressembler à libsql://nom-de-la-base-compte.turso.io (sans guillemets ni espaces).';
  if (/\b401\b|\b403\b|unauthori[sz]ed|forbidden|jwt|token/i.test(msg))
    return 'Turso refuse la connexion : DATABASE_AUTH_TOKEN est invalide ou a été révoqué. Créez un nouveau token Turso, mettez-le dans Vercel, puis redéployez.';
  if (code === 'ENOTFOUND' || /\b404\b|not found|ENOTFOUND|getaddrinfo/i.test(msg))
    return 'Base Turso introuvable : vérifiez DATABASE_URL (nom de la base, région) et que la base existe toujours.';
  return 'Erreur inattendue au démarrage : consultez les journaux de la fonction sur Vercel (onglet Logs).';
}
