import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDDragon } from './ddragon.js';

const fakeData = { data: Object.fromEntries(Array.from({ length: 172 }, (_, i) => [`C${i}`, { key: String(i + 1), id: `C${i}`, name: `Champion ${i}`, title: '', tags: [] }])) };

function mockFetch(t, ok = true) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (!ok) throw new TypeError('fetch failed');
    return { json: async () => (String(url).endsWith('versions.json') ? ['16.24.1'] : fakeData) };
  };
  t.after(() => (globalThis.fetch = real));
}

test('liste complète même si le dossier de cache n’existe pas (cas Vercel)', async (t) => {
  mockFetch(t);
  const dir = path.join(os.tmpdir(), `nzl-absent-${Date.now()}`, 'sous-dossier');
  const dd = await createDDragon(dir).load();
  assert.equal(dd.offline, false);
  assert.equal(Object.keys(dd.champions).length, 172);
  assert.equal(dd.version, '16.24.1');
  assert.ok(fs.existsSync(path.join(dir, 'ddragon-cache.json')));
});

test('liste complète même si le cache est impossible à écrire', async (t) => {
  mockFetch(t);
  const file = path.join(os.tmpdir(), `nzl-fichier-${Date.now()}`);
  fs.writeFileSync(file, 'pas un dossier'); // dataDir est un fichier : mkdir échoue
  const dd = await createDDragon(file).load();
  assert.equal(dd.offline, false);
  assert.equal(Object.keys(dd.champions).length, 172);
});

test('Data Dragon vraiment injoignable : liste de secours', async (t) => {
  mockFetch(t, false);
  const dd = await createDDragon(fs.mkdtempSync(path.join(os.tmpdir(), 'nzl-'))).load();
  assert.equal(dd.offline, true);
  assert.ok(Object.keys(dd.champions).length > 20);
});
