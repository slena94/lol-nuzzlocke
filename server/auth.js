// Comptes : e-mail + mot de passe. Mots de passe hachés avec scrypt, sessions dans un cookie signé (HMAC).
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'nzl_session';
const SESSION_DAYS = 30;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

export function normalizeEmail(email) {
  const e = String(email ?? '').trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw fail('Adresse e-mail invalide.');
  return e;
}

export function checkPassword(pw) {
  const p = String(pw ?? '');
  if (p.length < 8) throw fail('Le mot de passe doit faire au moins 8 caractères.');
  if (p.length > 200) throw fail('Mot de passe trop long.');
  return p;
}

/** Pseudo public (classement) : 3 à 20 caractères, lettres, chiffres, espace, _ - . */
export function checkDisplayName(name) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (n.length < 3 || n.length > 20) throw fail('Le pseudo doit faire entre 3 et 20 caractères.');
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(n)) throw fail('Le pseudo ne peut contenir que des lettres, des chiffres, des espaces et _ - .');
  return n;
}

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  const [algo, N, r, p, salt, hash] = String(stored).split('$');
  if (algo !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await scrypt(String(pw), Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(key, expected);
}

// Hachage factice pour garder le même temps de réponse quand l'e-mail n'existe pas.
const DUMMY_HASH = await hashPassword(crypto.randomBytes(12).toString('hex'));

// Code de secours : 16 caractères faciles à recopier (sans 0/O, 1/I/L), groupés par 4.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generateRecoveryCode() {
  const bytes = crypto.randomBytes(16);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return chars.match(/.{4}/g).join('-');
}
const normalizeRecovery = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

const RESET_TTL_MS = 60 * 60 * 1000;
export const INVITE_MIN = 6;

export function createAuth({ db, secret, secureCookies, adminEmails = [], mailer }) {
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET doit faire au moins 32 caractères.');

  const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

  function makeToken(user) {
    const payload = Buffer.from(JSON.stringify({ uid: user.id, sv: Number(user.session_version), exp: Date.now() + SESSION_DAYS * 864e5 })).toString('base64url');
    return `${payload}.${sign(payload)}`;
  }

  function readToken(token) {
    const [payload, mac] = String(token ?? '').split('.');
    if (!payload || !mac) return null;
    const expected = sign(payload);
    if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return data.exp > Date.now() ? data : null;
    } catch {
      return null;
    }
  }

  const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/', maxAge: SESSION_DAYS * 864e5 };
  const setSession = (res, user) => res.cookie(COOKIE, makeToken(user), cookieOpts);
  const clearSession = (res) => res.clearCookie(COOKIE, { ...cookieOpts, maxAge: undefined });

  const isAdmin = (user) => adminEmails.includes(user.email);
  const publicUser = (u) => ({
    id: u.id, email: u.email, displayName: u.display_name ?? null, createdAt: u.created_at, isAdmin: isAdmin(u), hasRecovery: !!u.recovery_hash,
  });

  async function claimDisplayName(userId, name) {
    const n = checkDisplayName(name);
    const other = await db.users.byDisplayName(n);
    if (other && other.id !== userId) throw fail('Ce pseudo est déjà pris.', 409);
    await db.users.setDisplayName(userId, n);
    return n;
  }

  /** Middleware : charge l'utilisateur depuis le cookie (req.user), sans bloquer. */
  async function loadUser(req, res, next) {
    try {
      const data = readToken(parseCookie(req.headers.cookie)[COOKIE]);
      if (data) {
        const u = await db.users.byId(data.uid);
        if (u && Number(u.session_version) === data.sv) req.user = u;
      }
      next();
    } catch (e) {
      next(e);
    }
  }

  function requireUser(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Connectez-vous pour continuer.', code: 'AUTH_REQUIRED' });
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user || !isAdmin(req.user)) return res.status(403).json({ error: 'Réservé aux administrateurs.' });
    next();
  }

  // ----- Code d'invitation (obligatoire, stocké en base, modifiable par un admin) -----
  const getInviteCode = () => db.settings.get('invite_code');
  async function setInviteCode(code) {
    const c = String(code ?? '').trim();
    if (c.length < INVITE_MIN || c.length > 64) throw fail(`Le code d’invitation doit faire entre ${INVITE_MIN} et 64 caractères.`);
    await db.settings.set('invite_code', c);
    return c;
  }
  async function checkInvite(invite) {
    const expected = await getInviteCode();
    const given = String(invite ?? '').trim();
    const ok = expected && given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    if (!ok) throw fail(expected ? 'Code d’invitation incorrect.' : 'Les inscriptions sont fermées (aucun code d’invitation défini).', 403);
  }

  async function newRecovery(userId) {
    const code = generateRecoveryCode();
    await db.users.setRecovery(userId, await hashPassword(normalizeRecovery(code)));
    return code;
  }

  async function register({ email, password, invite, displayName }) {
    await checkInvite(invite);
    const e = normalizeEmail(email);
    const p = checkPassword(password);
    // Pseudo de site facultatif (le classement affiche le compte LoL du run).
    const pseudo = String(displayName ?? '').trim() ? checkDisplayName(displayName) : null;
    if (await db.users.byEmail(e)) throw fail('Un compte existe déjà avec cette adresse.', 409);
    if (pseudo && (await db.users.byDisplayName(pseudo))) throw fail('Ce pseudo est déjà pris.', 409);
    const user = await db.users.create(e, await hashPassword(p));
    if (pseudo) await db.users.setDisplayName(user.id, pseudo);
    const recoveryCode = await newRecovery(user.id);
    return { user: await db.users.byId(user.id), recoveryCode };
  }

  async function login({ email, password }) {
    let e;
    try {
      e = normalizeEmail(email);
    } catch {
      throw fail('E-mail ou mot de passe incorrect.', 401);
    }
    const u = await db.users.byEmail(e);
    const ok = await verifyPassword(password ?? '', u?.password_hash ?? DUMMY_HASH);
    if (!u || !ok) throw fail('E-mail ou mot de passe incorrect.', 401);
    await db.users.touchLogin(u.id);
    return u;
  }

  async function changePassword(user, { current, next }) {
    if (!(await verifyPassword(current ?? '', user.password_hash))) throw fail('Mot de passe actuel incorrect.', 401);
    await db.users.setPassword(user.id, await hashPassword(checkPassword(next)));
    return db.users.byId(user.id);
  }

  /** Nouveau code de secours (l'ancien ne marche plus). */
  async function regenerateRecovery(user, { password }) {
    if (!(await verifyPassword(password ?? '', user.password_hash))) throw fail('Mot de passe incorrect.', 401);
    return newRecovery(user.id);
  }

  /** Mot de passe oublié, sans e-mail : e-mail + code de secours. Le code est remplacé après usage. */
  async function recoverWithCode({ email, code, password }) {
    const p = checkPassword(password);
    let u = null;
    try {
      u = await db.users.byEmail(normalizeEmail(email));
    } catch {}
    const ok = await verifyPassword(normalizeRecovery(code), u?.recovery_hash ?? DUMMY_HASH);
    if (!u || !u.recovery_hash || !ok) throw fail('E-mail ou code de secours incorrect.', 401);
    await db.users.setPassword(u.id, await hashPassword(p));
    const recoveryCode = await newRecovery(u.id);
    return { user: await db.users.byId(u.id), recoveryCode };
  }

  /** Mot de passe oublié, par e-mail : envoie un lien valable 1 h. Ne révèle jamais si l'adresse existe. */
  async function requestReset({ email }, appUrl, emailTemplate) {
    if (!mailer.enabled) throw fail('L’envoi d’e-mails n’est pas configuré sur ce site : utilisez votre code de secours.', 503);
    let u = null;
    try {
      u = await db.users.byEmail(normalizeEmail(email));
    } catch {
      throw fail('Adresse e-mail invalide.');
    }
    if (!u) return;
    const token = crypto.randomBytes(32).toString('base64url');
    await db.resets.create(sha256(token), u.id, Date.now() + RESET_TTL_MS);
    const link = `${appUrl}/reinitialiser?token=${token}`;
    await mailer.send({ to: u.email, ...emailTemplate(link) });
    db.resets.purge().catch(() => {});
  }

  async function resetWithToken({ token, password }) {
    const p = checkPassword(password);
    const userId = await db.resets.consume(sha256(String(token ?? '')));
    if (!userId) throw fail('Ce lien est invalide, expiré ou déjà utilisé. Refaites une demande.', 400);
    await db.users.setPassword(userId, await hashPassword(p));
    return db.users.byId(userId);
  }

  async function updateProfile(user, { displayName }) {
    await claimDisplayName(user.id, displayName);
    return db.users.byId(user.id);
  }

  async function deleteAccount(user, { password }) {
    if (!(await verifyPassword(password ?? '', user.password_hash))) throw fail('Mot de passe incorrect.', 401);
    await db.users.remove(user.id);
  }

  return {
    loadUser, requireUser, requireAdmin, register, login, changePassword, deleteAccount, regenerateRecovery, recoverWithCode,
    requestReset, resetWithToken, updateProfile, getInviteCode, setInviteCode, setSession, clearSession, publicUser, isAdmin, mailEnabled: mailer.enabled,
  };
}

/** Limiteur stocké en base : fonctionne même quand le site tourne sur plusieurs instances (Vercel). */
export function dbRateLimit(db, { name, windowMs, max, key = (req) => req.ip, message = 'Trop de tentatives, réessayez dans quelques minutes.' }) {
  return async (req, res, next) => {
    try {
      const r = await db.limits.hit(`${name}:${key(req)}`, windowMs, max);
      if (!r.ok) {
        res.set('Retry-After', String(r.retryAfter));
        return res.status(429).json({ error: message });
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function parseCookie(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Limiteur simple en mémoire : max requêtes par fenêtre et par clé (IP…). */
export function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'Trop de tentatives, réessayez dans quelques minutes.' }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const h = hits.get(k) ?? { n: 0, reset: now + windowMs };
    if (h.reset < now) Object.assign(h, { n: 0, reset: now + windowMs });
    h.n++;
    hits.set(k, h);
    if (h.n > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
