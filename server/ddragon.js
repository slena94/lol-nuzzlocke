// Liste des champions via Data Dragon (CDN public de Riot, sans clé).
import fs from 'node:fs/promises';
import path from 'node:path';
import { networkError } from './riot.js';

const DD = 'https://ddragon.leagueoflegends.com';
const TTL = 12 * 3600 * 1000;

// Secours hors-ligne (sous-ensemble) si Data Dragon est injoignable.
const FALLBACK = [
  [1, 'Annie'], [2, 'Olaf'], [3, 'Galio'], [5, 'XinZhao', 'Xin Zhao'], [10, 'Kayle'], [11, 'MasterYi', 'Maître Yi'],
  [12, 'Alistar'], [13, 'Ryze'], [17, 'Teemo'], [18, 'Tristana'], [21, 'MissFortune', 'Miss Fortune'], [22, 'Ashe'],
  [24, 'Jax'], [25, 'Morgana'], [32, 'Amumu'], [37, 'Sona'], [39, 'Irelia'], [40, 'Janna'], [51, 'Caitlyn'],
  [53, 'Blitzcrank'], [54, 'Malphite'], [55, 'Katarina'], [61, 'Orianna'], [64, 'LeeSin', 'Lee Sin'], [67, 'Vayne'],
  [81, 'Ezreal'], [84, 'Akali'], [86, 'Garen'], [89, 'Leona'], [92, 'Riven'], [99, 'Lux'], [103, 'Ahri'],
  [105, 'Fizz'], [122, 'Darius'], [157, 'Yasuo'], [202, 'Jhin'], [222, 'Jinx'], [236, 'Lucian'], [238, 'Zed'],
  [254, 'Vi'], [266, 'Aatrox'], [412, 'Thresh'], [875, 'Sett'],
];

export function createDDragon(dataDir) {
  const cacheFile = path.join(dataDir, 'ddragon-cache.json');
  let mem = null;

  async function get(url) {
    try {
      return await (await fetch(url)).json();
    } catch (e) {
      throw networkError(e, 'ddragon.leagueoflegends.com');
    }
  }

  async function fetchFresh() {
    const versions = await get(`${DD}/api/versions.json`);
    const version = versions[0];
    const json = await get(`${DD}/cdn/${version}/data/fr_FR/champion.json`);
    const champions = {};
    for (const c of Object.values(json.data)) {
      champions[c.key] = { key: c.key, id: c.id, name: c.name, title: c.title, tags: c.tags };
    }
    return { version, champions, fetchedAt: Date.now(), offline: false };
  }

  async function load() {
    if (mem && Date.now() - mem.fetchedAt < TTL) return mem;
    let disk = null;
    try {
      disk = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    } catch {}
    if (disk && !disk.offline && Date.now() - disk.fetchedAt < TTL) return (mem = disk);
    try {
      mem = await fetchFresh();
      await fs.writeFile(cacheFile, JSON.stringify(mem));
    } catch (e) {
      if (disk && !disk.offline) mem = disk;
      else {
        console.warn('[ddragon] injoignable, liste de secours utilisée :', e.message);
        const champions = {};
        for (const [key, id, name] of FALLBACK) champions[key] = { key: String(key), id, name: name ?? id, title: '', tags: [] };
        mem = { version: '14.24.1', champions, fetchedAt: Date.now(), offline: true };
      }
    }
    return mem;
  }

  return { load };
}
