// Stockage JSON simple (un fichier par run) avec écriture atomique.
import fs from 'node:fs/promises';
import path from 'node:path';

export function createStore(dir) {
  const runsDir = path.join(dir, 'runs');
  const locks = new Map();

  async function init() {
    await fs.mkdir(runsDir, { recursive: true });
  }
  const file = (id) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Object.assign(new Error('Identifiant de run invalide.'), { status: 400 });
    return path.join(runsDir, `${id}.json`);
  };

  async function get(id) {
    try {
      return JSON.parse(await fs.readFile(file(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async function save(run) {
    const f = file(run.id);
    const tmp = `${f}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(run, null, 2));
    await fs.rename(tmp, f);
    return run;
  }

  async function list() {
    const names = (await fs.readdir(runsDir)).filter((n) => n.endsWith('.json'));
    const runs = await Promise.all(names.map((n) => fs.readFile(path.join(runsDir, n), 'utf8').then(JSON.parse)));
    return runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function remove(id) {
    await fs.rm(file(id), { force: true });
  }

  /** Exécute fn(run) en exclusivité pour ce run puis sauvegarde. */
  async function update(id, fn) {
    const prev = locks.get(id) ?? Promise.resolve();
    let release;
    const next = new Promise((r) => (release = r));
    const chain = prev.then(() => next);
    locks.set(id, chain);
    await prev;
    try {
      const run = await get(id);
      if (!run) throw Object.assign(new Error('Run introuvable.'), { status: 404 });
      const result = await fn(run);
      await save(run);
      return result ?? run;
    } finally {
      release();
      if (locks.get(id) === chain) locks.delete(id);
    }
  }

  return { init, get, save, list, remove, update, dir };
}
