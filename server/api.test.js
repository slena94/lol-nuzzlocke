import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDb } from './db.js';
import { createApp } from './app.js';
import { createRun, chooseStarter, classifyMatch, applyCountedGame, withDerived } from './rules.js';

const champions = Object.fromEntries(
  ['Annie', 'Olaf', 'Galio', 'Ahri', 'Garen', 'Lux', 'Jinx', 'Vi', 'Zed', 'Yasuo', 'Teemo', 'Ashe', 'Sona'].map((n, i) => [
    String(i + 1),
    { key: String(i + 1), id: n, name: n, title: '', tags: [] },
  ]),
);
const ddragonClient = { load: async () => ({ version: '1', champions, offline: false }) };

const INVITE = 'invite-test';

/** Faux service d'e-mail : garde les messages envoyés. */
function fakeMailer() {
  const sent = [];
  return { enabled: true, sent, send: async (m) => sent.push(m) };
}

async function startServer(t, over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nzl-'));
  const db = await createDb({ url: `file:${path.join(dir, 'test.db')}` });
  await db.settings.set('invite_code', INVITE);
  const mailer = over.mailer ?? fakeMailer();
  const { app } = createApp({
    db, dataDir: dir, apiKey: null, production: false, sessionSecret: 'x'.repeat(40),
    adminEmails: ['admin@test.fr'], allowSimulation: false, ddragonClient, appUrl: 'https://nuzlocke.test', mailer, ...over,
  });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((r) => server.close(r)));
  return { base, db, mailer };
}
const pseudoOf = (email) => `J-${email.split('@')[0]}`.slice(0, 20);
const reg = (c, email, password = 'motdepasse1', invite = INVITE, displayName = pseudoOf(email)) =>
  c('POST', '/api/auth/register', { email, password, invite, displayName });

/** Petit client HTTP qui garde le cookie de session. */
function client(base, headers = {}) {
  let cookie = '';
  return async function call(method, url, body) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const data = res.status === 204 ? null : await res.json();
    return { status: res.status, data };
  };
}

test('inscription, connexion, session et déconnexion', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  assert.equal((await a('GET', '/api/auth/me')).status, 401);
  assert.equal((await reg(a, 'bad', '12345678')).status, 400);
  assert.equal((await reg(a, 'a@test.fr', 'court')).status, 400);
  const r = await reg(a, ' A@Test.fr ', 'motdepasse1');
  assert.equal(r.status, 201);
  assert.equal(r.data.email, 'a@test.fr');
  assert.equal((await a('GET', '/api/auth/me')).data.email, 'a@test.fr');
  assert.equal((await reg(a, 'a@test.fr', 'autremotdepasse')).status, 409);
  await a('POST', '/api/auth/logout');
  assert.equal((await a('GET', '/api/auth/me')).status, 401);
  assert.equal((await a('POST', '/api/auth/login', { email: 'a@test.fr', password: 'mauvais!!' })).status, 401);
  assert.equal((await a('POST', '/api/auth/login', { email: 'inconnu@test.fr', password: 'motdepasse1' })).status, 401);
  assert.equal((await a('POST', '/api/auth/login', { email: 'A@test.fr', password: 'motdepasse1' })).status, 200);
  assert.equal((await a('GET', '/api/auth/me')).status, 200);
  const row = await s.db.users.byEmail('a@test.fr');
  assert.ok(row.password_hash.startsWith('scrypt$') && !row.password_hash.includes('motdepasse1'));
});

test('chaque compte ne voit que ses propres runs', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  const b = client(s.base);
  await reg(a, 'a@test.fr', 'motdepasse1');
  await reg(b, 'b@test.fr', 'motdepasse2');

  // A crée deux runs avec deux comptes Riot différents
  const r1 = (await a('POST', '/api/runs', { gameName: 'Main', tagLine: 'EUW', mode: 'mock' })).data;
  const r2 = (await a('POST', '/api/runs', { gameName: 'Smurf', tagLine: 'EUW', mode: 'mock' })).data;
  assert.ok(r1.id && r2.id && r1.player.puuid !== r2.player.puuid);
  await a('POST', `/api/runs/${r1.id}/starter`, { championId: r1.starterChoices[0] });

  assert.equal((await a('GET', '/api/runs')).data.length, 2);
  assert.equal((await b('GET', '/api/runs')).data.length, 0);

  // B ne peut ni lire, ni modifier, ni supprimer les runs de A
  assert.equal((await b('GET', `/api/runs/${r1.id}`)).status, 404);
  assert.equal((await b('POST', `/api/runs/${r1.id}/abandon`)).status, 404);
  assert.equal((await b('POST', `/api/runs/${r1.id}/simulate`, { win: true })).status, 404);
  assert.equal((await b('PATCH', `/api/runs/${r1.id}/champions/x`, { nickname: 'pirate' })).status, 404);
  await b('DELETE', `/api/runs/${r1.id}`);
  assert.equal((await a('GET', `/api/runs/${r1.id}`)).status, 200);
  assert.equal((await b('GET', '/api/pokedex')).data.runs, 0);

  // Non connecté : rien
  const anon = client(s.base);
  assert.equal((await anon('GET', '/api/runs')).status, 401);
  assert.equal((await anon('GET', `/api/runs/${r1.id}`)).status, 401);

  // A joue normalement
  const sim = await a('POST', `/api/runs/${r1.id}/simulate`, { win: true, kills: 2 });
  assert.equal(sim.status, 200);
  assert.equal(sim.data.run.gamesPlayed, 1);
});

test('changement de mot de passe : les autres sessions sont déconnectées', async (t) => {
  const s = await startServer(t);
  const phone = client(s.base);
  const laptop = client(s.base);
  await reg(phone, 'a@test.fr', 'motdepasse1');
  await laptop('POST', '/api/auth/login', { email: 'a@test.fr', password: 'motdepasse1' });
  assert.equal((await laptop('POST', '/api/auth/password', { current: 'faux-faux', next: 'nouveau-mdp' })).status, 401);
  assert.equal((await laptop('POST', '/api/auth/password', { current: 'motdepasse1', next: 'nouveau-mdp' })).status, 200);
  assert.equal((await laptop('GET', '/api/auth/me')).status, 200);
  assert.equal((await phone('GET', '/api/auth/me')).status, 401);
  assert.equal((await phone('POST', '/api/auth/login', { email: 'a@test.fr', password: 'nouveau-mdp' })).status, 200);
});

test('suppression du compte et de ses runs', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  await reg(a, 'a@test.fr', 'motdepasse1');
  await a('POST', '/api/runs', { gameName: 'Main', tagLine: 'EUW', mode: 'mock' });
  assert.equal((await a('DELETE', '/api/auth/me', { password: 'mauvais!' })).status, 401);
  assert.equal((await a('DELETE', '/api/auth/me', { password: 'motdepasse1' })).status, 204);
  assert.equal((await a('GET', '/api/auth/me')).status, 401);
  assert.equal(await s.db.users.byEmail('a@test.fr'), null);
  assert.equal((await s.db.client.execute('SELECT COUNT(*) n FROM runs')).rows[0].n, 0);
});

test('code d’invitation toujours obligatoire, modifiable par un admin', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  assert.equal((await a('GET', '/api/config')).data.inviteRequired, true);
  assert.equal((await a('POST', '/api/auth/register', { email: 'a@test.fr', password: 'motdepasse1' })).status, 403);
  assert.equal((await reg(a, 'a@test.fr', 'motdepasse1', 'mauvais-code')).status, 403);
  assert.equal((await reg(a, 'a@test.fr', 'motdepasse1', ` ${INVITE} `)).status, 201);
  // un joueur normal ne voit ni ne change le code
  assert.equal((await a('GET', '/api/admin/invite')).status, 403);
  assert.equal((await a('PUT', '/api/admin/invite', { code: 'pirate-code' })).status, 403);
  // l'admin le change : l'ancien ne marche plus
  const admin = client(s.base);
  await reg(admin, 'admin@test.fr');
  assert.equal((await admin('GET', '/api/admin/invite')).data.code, INVITE);
  assert.equal((await admin('PUT', '/api/admin/invite', { code: 'court' })).status, 400);
  assert.equal((await admin('PUT', '/api/admin/invite', { code: 'nouveau-code-2027' })).data.code, 'nouveau-code-2027');
  assert.equal((await reg(client(s.base), 'b@test.fr', 'motdepasse1', INVITE)).status, 403);
  assert.equal((await reg(client(s.base), 'b@test.fr', 'motdepasse1', 'nouveau-code-2027')).status, 201);
});

test('sans code en base, les inscriptions sont fermées', async (t) => {
  const s = await startServer(t);
  await s.db.client.execute("DELETE FROM settings WHERE key = 'invite_code'");
  const r = await reg(client(s.base), 'a@test.fr');
  assert.equal(r.status, 403);
  assert.match(r.data.error, /fermées/);
});

test('mot de passe oublié : lien par e-mail, valable une seule fois', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  await reg(a, 'a@test.fr');
  const anon = client(s.base);
  // adresse inconnue : même réponse, aucun e-mail
  assert.equal((await anon('POST', '/api/auth/forgot', { email: 'inconnu@test.fr' })).status, 200);
  assert.equal(s.mailer.sent.length, 0);
  assert.equal((await anon('POST', '/api/auth/forgot', { email: 'A@test.fr' })).status, 200);
  assert.equal(s.mailer.sent.length, 1);
  const mail = s.mailer.sent[0];
  assert.equal(mail.to, 'a@test.fr');
  const link = mail.text.match(/https:\/\/nuzlocke\.test\/reinitialiser\?token=([\w-]+)/);
  assert.ok(link, mail.text);
  assert.equal((await anon('POST', '/api/auth/reset', { token: 'faux', password: 'nouveau-mdp' })).status, 400);
  assert.equal((await anon('POST', '/api/auth/reset', { token: link[1], password: 'court' })).status, 400);
  const ok = await anon('POST', '/api/auth/reset', { token: link[1], password: 'nouveau-mdp' });
  assert.equal(ok.status, 200);
  assert.equal((await anon('GET', '/api/auth/me')).data.email, 'a@test.fr'); // connecté directement
  assert.equal((await a('GET', '/api/auth/me')).status, 401); // ancienne session coupée
  assert.equal((await anon('POST', '/api/auth/reset', { token: link[1], password: 'encore-un-autre' })).status, 400); // déjà utilisé
  assert.equal((await client(s.base)('POST', '/api/auth/login', { email: 'a@test.fr', password: 'nouveau-mdp' })).status, 200);
});

test('lien expiré refusé', async (t) => {
  const s = await startServer(t);
  await reg(client(s.base), 'a@test.fr');
  const anon = client(s.base);
  await anon('POST', '/api/auth/forgot', { email: 'a@test.fr' });
  const token = s.mailer.sent[0].text.match(/token=([\w-]+)/)[1];
  await s.db.client.execute('UPDATE password_resets SET expires_at = 0');
  assert.equal((await anon('POST', '/api/auth/reset', { token, password: 'nouveau-mdp' })).status, 400);
});

test('mot de passe oublié : code de secours, remplacé après usage', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  const r = await reg(a, 'a@test.fr');
  const code = r.data.recoveryCode;
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(r.data.hasRecovery, true);
  const row = await s.db.users.byEmail('a@test.fr');
  assert.ok(!row.recovery_hash.includes(code.replace(/-/g, '')));

  const anon = client(s.base);
  assert.equal((await anon('POST', '/api/auth/recover', { email: 'a@test.fr', code: 'AAAA-BBBB-CCCC-DDDD', password: 'nouveau-mdp' })).status, 401);
  const ok = await anon('POST', '/api/auth/recover', { email: 'a@test.fr', code: code.toLowerCase().replace(/-/g, ' '), password: 'nouveau-mdp' });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.recoveryCode && ok.data.recoveryCode !== code);
  assert.equal((await anon('POST', '/api/auth/recover', { email: 'a@test.fr', code, password: 'encore-autre' })).status, 401); // ancien code mort
  assert.equal((await a('GET', '/api/auth/me')).status, 401);

  // nouveau code depuis « Mon compte » (mot de passe demandé)
  assert.equal((await anon('POST', '/api/auth/recovery-code', { password: 'faux-faux' })).status, 401);
  const regen = await anon('POST', '/api/auth/recovery-code', { password: 'nouveau-mdp' });
  assert.equal(regen.status, 200);
  assert.notEqual(regen.data.recoveryCode, ok.data.recoveryCode);
});

test('sans SMTP en ligne : e-mail désactivé, code de secours toujours possible', async (t) => {
  const s = await startServer(t, { production: true, mailer: { enabled: false, send: async () => { throw new Error('non'); } } });
  const cfg = (await client(s.base)('GET', '/api/config')).data;
  assert.equal(cfg.mailEnabled, false);
  assert.equal((await client(s.base)('POST', '/api/auth/forgot', { email: 'a@test.fr' })).status, 503);
});

test('synchronisation découpée par lots', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  await reg(a, 'admin@test.fr');
  let run = (await a('POST', '/api/runs', { gameName: 'Main', tagLine: 'EUW', mode: 'mock' })).data;
  run = await a('POST', `/api/runs/${run.id}/starter`, { championId: run.starterChoices[0] }).then((r) => r.data);
  const champ = run.champions[0].championId;
  // 12 parties « de repos » (hors équipe) en attente : aucune capture ne coupe le traitement
  for (let i = 0; i < 12; i++) {
    await s.db.mock.add({
      matchId: `M${i}`, gameCreation: Date.now() + i, gameDuration: 1500, queueId: 420, remake: false, participantId: 1,
      participants: { 1: champ === '1' ? '2' : '1' }, killEvents: [], teamKills: 10, teamDamage: 50000,
      me: { championId: champ === '1' ? '2' : '1', win: true, kills: 1, deaths: 1, assists: 1, damage: 10000, cs: 100, gold: 5000, largestMultiKill: 1 },
    }, run.player.puuid);
  }
  const first = (await a('POST', `/api/runs/${run.id}/sync`)).data.sync;
  assert.deepEqual([first.processed, first.remaining], [8, 4]);
  const second = (await a('POST', `/api/runs/${run.id}/sync`)).data.sync;
  assert.deepEqual([second.processed, second.remaining], [4, 0]);
});

test('en ligne : simulation réservée aux admins, origine vérifiée, cookie sécurisé', async (t) => {
  const s = await startServer(t, { production: true });
  const user = client(s.base);
  const admin = client(s.base);
  const raw = await fetch(`${s.base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'x@test.fr', password: 'motdepasse1', invite: INVITE, displayName: 'Joueur X' }),
  });
  const setCookie = raw.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=Lax/i);

  const u = await reg(user, 'u@test.fr', 'motdepasse1');
  assert.equal(u.data.canSimulate, false);
  // Le cookie « Secure » n'est pas renvoyé en HTTP par un navigateur ; ici on le renvoie à la main.
  assert.equal((await user('POST', '/api/runs', { gameName: 'A', tagLine: 'EUW', mode: 'mock' })).status, 403);
  const ad = await reg(admin, 'admin@test.fr', 'motdepasse1');
  assert.equal(ad.data.canSimulate, true);
  assert.equal((await admin('POST', '/api/runs', { gameName: 'A', tagLine: 'EUW', mode: 'mock' })).status, 201);

  const evil = client(s.base, { origin: 'https://site-malveillant.example' });
  assert.equal((await evil('POST', '/api/auth/login', { email: 'u@test.fr', password: 'motdepasse1' })).status, 403);
});

test('trop de tentatives de connexion : blocage temporaire', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  let last;
  for (let i = 0; i < 22; i++) last = await a('POST', '/api/auth/login', { email: 'a@test.fr', password: 'nimportequoi' });
  assert.equal(last.status, 429);
});

test('pseudo de site : facultatif, mais valide et unique s’il est fourni', async (t) => {
  const s = await startServer(t);
  assert.equal((await reg(client(s.base), 'sans@test.fr', 'motdepasse1', INVITE, '')).status, 201);
  const a = client(s.base);
  assert.equal((await reg(a, 'a@test.fr', 'motdepasse1', INVITE, 'x')).status, 400);
  assert.equal((await reg(a, 'a@test.fr', 'motdepasse1', INVITE, '<script>')).status, 400);
  const r = await reg(a, 'a@test.fr', 'motdepasse1', INVITE, '  Sandrito   77 ');
  assert.equal(r.status, 201);
  assert.equal(r.data.displayName, 'Sandrito 77');
  assert.equal((await reg(client(s.base), 'b@test.fr', 'motdepasse1', INVITE, 'sandrito 77')).status, 409); // insensible à la casse
  const b = client(s.base);
  await reg(b, 'b@test.fr', 'motdepasse1', INVITE, 'Trollito');
  assert.equal((await b('PATCH', '/api/auth/me', { displayName: 'SANDRITO 77' })).status, 409);
  assert.equal((await b('PATCH', '/api/auth/me', { displayName: 'Trollito Le Grand' })).data.displayName, 'Trollito Le Grand');
  assert.equal((await a('PATCH', '/api/auth/me', { displayName: 'Sandrito 77' })).status, 200); // garder le sien
});

/** Fabrique un run « réel » (mode riot) avec un nombre de champions vus/capturés contrôlé. */
function craftRun({ seen, wins, losses = 0, gameName }) {
  const run = chooseStarter(createRun({ mode: 'riot', queueMode: 'ranked', player: { gameName, tagLine: 'EUW', puuid: gameName, platform: 'EUW' }, starterChoices: ['1'] }), '1');
  let n = 0;
  const game = (win) => {
    const parts = { 1: '1' };
    for (let i = 0; i < 9; i++) parts[i + 2] = String(100 + ((n * 9 + i) % seen));
    const m = {
      matchId: `${gameName}-${n++}`, gameCreation: Date.now(), gameDuration: 1800, queueId: 420, remake: false, participants: parts, teamKills: 20, teamDamage: 60000,
      me: { championId: '1', win, kills: 5, deaths: win ? 1 : 6, assists: 5, damage: win ? 20000 : 5000, cs: 200, gold: 9000, largestMultiKill: 1 },
    };
    run.champions[0].obedience = 5;
    const cls = classifyMatch(run, m);
    if (cls.kind === 'counted') applyCountedGame(run, m, cls.champ, []);
  };
  for (let i = 0; i < wins; i++) game(true);
  for (let i = 0; i < losses; i++) game(false);
  return withDerived(run);
}

test('classements : top 10 personnel et global, sans fuite de données', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  const b = client(s.base);
  const ua = (await reg(a, 'a@test.fr', 'motdepasse1', INVITE, 'Sandrito')).data;
  const ub = (await reg(b, 'b@test.fr', 'motdepasse1', INVITE, 'Trollito')).data;
  // A : 3 runs ; B : 9 runs (dont un très bon) ; plus un run de simulation de B, exclu du global
  for (const [i, seen] of [[1, 12], [2, 30], [3, 8]]) await s.db.runs.insert(craftRun({ seen, wins: 3, gameName: `A${i}` }), ua.id);
  for (let i = 0; i < 9; i++) await s.db.runs.insert(craftRun({ seen: 5 + i * 2, wins: 2 + (i % 3), losses: i % 2, gameName: `B${i}` }), ub.id);
  await s.db.runs.insert(craftRun({ seen: 9 + 1, wins: 6, gameName: 'Bstar' }), ub.id);
  const sim = craftRun({ seen: 60, wins: 8, gameName: 'Sim' });
  sim.mode = 'mock'; // le meilleur run « découverts »… mais en simulation
  sim.player.tagLine = 'X';
  await s.db.runs.insert(sim, ub.id);

  const mine = (await a('GET', '/api/leaderboard?scope=me')).data;
  assert.equal(mine.boards.seen.length, 3);
  assert.deepEqual(mine.boards.seen.map((e) => e.riotId), ['A2#EUW', 'A1#EUW', 'A3#EUW']);
  assert.ok(mine.boards.seen.every((e) => e.mine && e.runId));

  const global = (await a('GET', '/api/leaderboard?scope=global')).data;
  for (const key of ['seen', 'captured', 'note']) {
    const board = global.boards[key];
    assert.equal(board.length, 10, key);
    assert.deepEqual(board.map((e) => e.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let i = 1; i < board.length; i++) assert.ok(board[i - 1].value >= board[i].value, `${key} trié`);
    assert.ok(!board.some((e) => e.riotId === 'Sim#X'), 'simulation exclue du global');
  }
  assert.equal(global.boards.seen[0].riotId, 'A2#EUW');
  assert.equal(global.boards.seen[0].player, 'A2');
  assert.ok(global.boards.note.every((e) => e.player && !('pseudo' in e)), 'joueur = compte LoL du run');
  const json = JSON.stringify(global);
  assert.ok(!json.includes('@test.fr'), 'aucune adresse e-mail');
  const others = global.boards.note.filter((e) => !e.mine);
  assert.ok(others.length && others.every((e) => e.runId === null), 'pas d’identifiant des runs des autres');

  // Mon top 10 inclut la simulation de B ? Non : uniquement les runs de B côté B
  const mineB = (await b('GET', '/api/leaderboard?scope=me')).data;
  assert.equal(mineB.boards.seen[0].riotId, 'Sim#X');
  assert.equal(mineB.boards.seen[0].simulation, true, 'simulation visible et signalée dans mon classement');
  assert.equal((await client(s.base)('GET', '/api/leaderboard?scope=global')).status, 401);
});

test('classement des champions par niveau (mes runs et global)', async (t) => {
  const s = await startServer(t);
  const a = client(s.base);
  const b = client(s.base);
  const ua = (await reg(a, 'a@test.fr')).data;
  const ub = (await reg(b, 'b@test.fr')).data;
  const ra = craftRun({ seen: 10, wins: 7, gameName: 'Sacha' }); // starter niveau 8
  ra.champions[0].nickname = 'Pikachu';
  const rb = craftRun({ seen: 10, wins: 4, gameName: 'Ondine' }); // niveau 5
  rb.champions[0].nickname = 'Stari';
  const rsim = craftRun({ seen: 10, wins: 12, gameName: 'Simu' }); // niveau 13, mais simulation
  rsim.mode = 'mock';
  await s.db.runs.insert(withDerived(ra), ua.id);
  await s.db.runs.insert(withDerived(rb), ub.id);
  await s.db.runs.insert(withDerived(rsim), ub.id);

  const global = (await a('GET', '/api/leaderboard?scope=global')).data.boards.levels;
  assert.deepEqual(global.map((e) => [e.nickname, e.player, e.level]), [['Pikachu', 'Sacha', 8], ['Stari', 'Ondine', 5]]);
  assert.equal(global[0].mine, true);
  assert.ok(global[0].runId);
  assert.equal(global[1].runId, null);
  assert.ok(!JSON.stringify(global).includes('@test.fr'));

  const mineB = (await b('GET', '/api/leaderboard?scope=me')).data.boards.levels;
  assert.deepEqual(mineB.map((e) => [e.player, e.level, e.simulation]), [['Simu', 13, true], ['Ondine', 5, false]]);
});

test('adresse officielle du site transmise au navigateur (redirection des anciens liens)', async (t) => {
  const s = await startServer(t, { canonicalHost: 'lol-nuzzlocke.vercel.app' });
  assert.equal((await client(s.base)('GET', '/api/config')).data.canonicalHost, 'lol-nuzzlocke.vercel.app');
  const local = await startServer(t);
  assert.equal((await client(local.base)('GET', '/api/config')).data.canonicalHost, null); // en local : pas de redirection
});
