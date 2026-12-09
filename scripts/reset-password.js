// Réinitialise le mot de passe d'un compte (en cas d'oubli). Déconnecte toutes ses sessions.
// Usage : npm run reset-password -- vous@exemple.fr NouveauMotDePasse
import { loadConfig } from '../server/config.js';
import { createDb } from '../server/db.js';
import { hashPassword, checkPassword } from '../server/auth.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage : npm run reset-password -- vous@exemple.fr NouveauMotDePasse');
  process.exit(1);
}
const cfg = loadConfig();
const db = await createDb({ url: cfg.databaseUrl, authToken: cfg.databaseAuthToken });
const user = await db.users.byEmail(email.trim().toLowerCase());
if (!user) {
  console.error(`Aucun compte pour ${email}.`);
  process.exit(1);
}
await db.users.setPassword(user.id, await hashPassword(checkPassword(password)));
console.log(`Mot de passe de ${user.email} réinitialisé.`);
db.close();
