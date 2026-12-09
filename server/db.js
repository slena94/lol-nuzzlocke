// Base de données libSQL : un fichier SQLite en local (file:data/nuzlocke.db), ou Turso en ligne (libsql://…).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     session_version INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL,
     last_login_at TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS runs (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     status TEXT NOT NULL,
     data TEXT NOT NULL,
     rev INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS runs_user ON runs(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS mock_matches (
     match_id TEXT PRIMARY KEY,
     puuid TEXT NOT NULL,
     game_creation INTEGER NOT NULL,
     data TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS mock_puuid ON mock_matches(puuid, game_creation)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS password_resets (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL,
     used_at TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)`,
];
// Colonnes ajoutées après coup (bases déjà créées)
const ALTERS = ['ALTER TABLE users ADD COLUMN recovery_hash TEXT', 'ALTER TABLE users ADD COLUMN display_name TEXT'];
// Index créés après les colonnes ajoutées
const LATE = ['CREATE UNIQUE INDEX IF NOT EXISTS users_display_name ON users(display_name COLLATE NOCASE)'];

const notFound = () => Object.assign(new Error('Run introuvable.'), { status: 404 });

export async function createDb({ url, authToken }) {
  const local = url.startsWith('file:');
  if (local) fs.mkdirSync(path.dirname(path.resolve(url.slice(5))), { recursive: true });
  // En ligne, le client « web » (HTTP, sans module natif) suffit et démarre plus vite.
  const { createClient } = local ? await import('@libsql/client') : await import('@libsql/client/web');
  const client = createClient({ url, authToken: authToken || undefined });
  if (local) await client.execute('PRAGMA foreign_keys = ON');
  for (const sql of MIGRATIONS) await client.execute(sql);
  for (const sql of ALTERS) {
    try {
      await client.execute(sql);
    } catch (e) {
      if (!/duplicate column/i.test(e.message)) throw e;
    }
  }
  for (const sql of LATE) await client.execute(sql);

  const one = async (sql, args = []) => (await client.execute({ sql, args })).rows[0] ?? null;
  const all = async (sql, args = []) => (await client.execute({ sql, args })).rows;
  const run = (sql, args = []) => client.execute({ sql, args });

  // ---------- Utilisateurs ----------
  const users = {
    byEmail: (email) => one('SELECT * FROM users WHERE email = ?', [email]),
    byId: (id) => one('SELECT * FROM users WHERE id = ?', [id]),
    async create(email, passwordHash) {
      const u = { id: crypto.randomUUID(), email, created_at: new Date().toISOString() };
      await run('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)', [u.id, email, passwordHash, u.created_at]);
      return users.byId(u.id);
    },
    touchLogin: (id) => run('UPDATE users SET last_login_at = ? WHERE id = ?', [new Date().toISOString(), id]),
    /** Change le mot de passe et invalide toutes les sessions existantes. */
    setPassword: (id, passwordHash) =>
      run('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?', [passwordHash, id]),
    byDisplayName: (name) => one('SELECT * FROM users WHERE display_name = ? COLLATE NOCASE', [name]),
    setDisplayName: (id, name) => run('UPDATE users SET display_name = ? WHERE id = ?', [name, id]),
    setRecovery: (id, recoveryHash) => run('UPDATE users SET recovery_hash = ? WHERE id = ?', [recoveryHash, id]),
    async remove(id) {
      await run('DELETE FROM password_resets WHERE user_id = ?', [id]);
      await run('DELETE FROM runs WHERE user_id = ?', [id]);
      await run('DELETE FROM users WHERE id = ?', [id]);
    },
    count: async () => Number((await one('SELECT COUNT(*) AS n FROM users')).n),
  };

  // ---------- Runs (toujours filtrés par utilisateur) ----------
  const locks = new Map();
  async function withLock(id, fn) {
    const prev = locks.get(id) ?? Promise.resolve();
    let release;
    const next = new Promise((r) => (release = r));
    const chain = prev.then(() => next);
    locks.set(id, chain);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (locks.get(id) === chain) locks.delete(id);
    }
  }

  const runs = {
    async get(id, userId) {
      const row = await one('SELECT data FROM runs WHERE id = ? AND user_id = ?', [id, userId]);
      return row ? JSON.parse(row.data) : null;
    },
    async list(userId) {
      const rows = await all('SELECT data FROM runs WHERE user_id = ? ORDER BY created_at DESC', [userId]);
      return rows.map((r) => JSON.parse(r.data));
    },
    async insert(r, userId) {
      const now = new Date().toISOString();
      await run('INSERT INTO runs (id, user_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
        r.id, userId, r.status, JSON.stringify(r), r.createdAt ?? now, now,
      ]);
      return r;
    },
    /** Lit, modifie avec fn(run) puis enregistre, en exclusivité (verrou + numéro de révision). */
    update(id, userId, fn) {
      return withLock(id, async () => {
        const row = await one('SELECT data, rev FROM runs WHERE id = ? AND user_id = ?', [id, userId]);
        if (!row) throw notFound();
        const r = JSON.parse(row.data);
        const result = await fn(r);
        const res = await run('UPDATE runs SET data = ?, status = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND user_id = ? AND rev = ?', [
          JSON.stringify(r), r.status, new Date().toISOString(), id, userId, row.rev,
        ]);
        if (!res.rowsAffected) throw Object.assign(new Error('Le run a été modifié en même temps ailleurs. Réessayez.'), { status: 409 });
        return result ?? r;
      });
    },
    async remove(id, userId) {
      await run('DELETE FROM runs WHERE id = ? AND user_id = ?', [id, userId]);
    },
    /** Tous les runs lancés, avec le pseudo de leur propriétaire (pour le classement global). */
    async listForLeaderboard(userId = null) {
      const rows = await all(
        `SELECT r.data, r.user_id, u.display_name FROM runs r JOIN users u ON u.id = r.user_id
         WHERE r.status != 'starter'${userId ? ' AND r.user_id = ?' : ''}`,
        userId ? [userId] : [],
      );
      return rows.map((r) => ({ run: JSON.parse(r.data), userId: r.user_id, displayName: r.display_name }));
    },
  };

  // ---------- Parties simulées ----------
  const mock = {
    async list(puuid, sinceMs) {
      const rows = await all('SELECT data FROM mock_matches WHERE puuid = ? AND game_creation >= ? ORDER BY game_creation', [puuid, sinceMs]);
      return rows.map((r) => JSON.parse(r.data));
    },
    async get(matchId) {
      const row = await one('SELECT data FROM mock_matches WHERE match_id = ?', [matchId]);
      return row ? JSON.parse(row.data) : null;
    },
    add: (m, puuid) => run('INSERT INTO mock_matches (match_id, puuid, game_creation, data) VALUES (?, ?, ?, ?)', [m.matchId, puuid, m.gameCreation, JSON.stringify(m)]),
  };

  // ---------- Réglages (code d'invitation…) ----------
  const settings = {
    get: async (key) => (await one('SELECT value FROM settings WHERE key = ?', [key]))?.value ?? null,
    set: (key, value) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]),
  };

  // ---------- Liens de réinitialisation de mot de passe ----------
  const resets = {
    create: (tokenHash, userId, expiresAt) =>
      run('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [tokenHash, userId, expiresAt]),
    /** Consomme un lien valide (une seule fois) et retourne l'id de l'utilisateur. */
    async consume(tokenHash) {
      const res = await run('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?', [
        new Date().toISOString(), tokenHash, Date.now(),
      ]);
      if (!res.rowsAffected) return null;
      const row = await one('SELECT user_id FROM password_resets WHERE token_hash = ?', [tokenHash]);
      await run('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL', [row.user_id]); // les autres liens deviennent invalides
      return row.user_id;
    },
    purge: () => run('DELETE FROM password_resets WHERE expires_at < ?', [Date.now() - 7 * 864e5]),
  };

  // ---------- Limitation des tentatives (partagée entre toutes les instances du serveur) ----------
  const limits = {
    /** Compte une tentative ; retourne false si la limite est dépassée. */
    async hit(key, windowMs, max) {
      const now = Date.now();
      await run(
        `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN reset_at < ? THEN 1 ELSE count + 1 END,
           reset_at = CASE WHEN reset_at < ? THEN ? ELSE reset_at END`,
        [key, now + windowMs, now, now, now + windowMs],
      );
      const row = await one('SELECT count, reset_at FROM rate_limits WHERE key = ?', [key]);
      return { ok: Number(row.count) <= max, retryAfter: Math.ceil((Number(row.reset_at) - now) / 1000) };
    },
    purge: () => run('DELETE FROM rate_limits WHERE reset_at < ?', [Date.now()]),
  };

  return { client, users, runs, mock, settings, resets, limits, close: () => client.close() };
}
