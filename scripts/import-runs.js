// Importe des runs JSON (ancien format data/runs/*.json) dans le compte d'un utilisateur existant.
// Usage : npm run import-runs -- vous@exemple.fr [dossier]   (dossier par défaut : data/runs)
// Pour importer vers la base en ligne, lancez-le avec DATABASE_URL et DATABASE_AUTH_TOKEN de Turso.
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { createDb } from '../server/db.js';
import { ensureRun, withDerived } from '../server/rules.js';

const [email, dir = 'data/runs'] = process.argv.slice(2);
if (!email) {
  console.error('Usage : npm run import-runs -- vous@exemple.fr [dossier]');
  process.exit(1);
}
const cfg = loadConfig();
const db = await createDb({ url: cfg.databaseUrl, authToken: cfg.databaseAuthToken });
const user = await db.users.byEmail(email.trim().toLowerCase());
if (!user) {
  console.error(`Aucun compte pour ${email}. Créez d'abord le compte sur le site, puis relancez l'import.`);
  process.exit(1);
}
const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'));
let ok = 0;
let skipped = 0;
for (const f of files) {
  const run = withDerived(ensureRun(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))));
  const exists = await db.client.execute({ sql: 'SELECT user_id FROM runs WHERE id = ?', args: [run.id] });
  if (exists.rows.length) {
    console.log(`  déjà présent : ${f}`);
    skipped++;
    continue;
  }
  await db.runs.insert(run, user.id);
  console.log(`  importé : ${run.player.gameName}#${run.player.tagLine} (${run.status}, ${run.gamesPlayed} parties)`);
  ok++;
}
console.log(`${ok} run(s) importé(s), ${skipped} déjà présent(s), vers ${cfg.databaseUrl.startsWith('file:') ? 'la base locale' : 'la base distante'}.`);
db.close();
