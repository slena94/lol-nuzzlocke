import { loadConfig, seedInviteCode } from './config.js';
import { createDb } from './db.js';
import { createApp } from './app.js';

const cfg = loadConfig();
const db = await createDb({ url: cfg.databaseUrl, authToken: cfg.databaseAuthToken });
await seedInviteCode(db, cfg);
const { app, riot } = createApp({ ...cfg, db });

app.listen(cfg.port, () => {
  const where = cfg.databaseUrl.startsWith('file:') ? 'base locale' : 'base distante';
  console.log(
    `Nuzlocke LoL — http://localhost:${cfg.port} · ${where} · ${riot ? 'API Riot activée' : 'mode simulation uniquement'}` +
      ` · inscription sur invitation${cfg.production ? ' · production' : ''}`,
  );
});
