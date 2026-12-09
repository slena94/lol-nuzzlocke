// Client API Riot (Account-V1 + Match-V5) avec limitation de débit et cache disque.
import fs from 'node:fs/promises';
import path from 'node:path';

export const PLATFORMS = {
  EUW: { label: 'Europe Ouest', region: 'europe' },
  EUNE: { label: 'Europe Nord & Est', region: 'europe' },
  TR: { label: 'Turquie', region: 'europe' },
  RU: { label: 'Russie', region: 'europe' },
  ME: { label: 'Moyen-Orient', region: 'europe' },
  NA: { label: 'Amérique du Nord', region: 'americas' },
  BR: { label: 'Brésil', region: 'americas' },
  LAN: { label: 'Amérique latine Nord', region: 'americas' },
  LAS: { label: 'Amérique latine Sud', region: 'americas' },
  KR: { label: 'Corée', region: 'asia' },
  JP: { label: 'Japon', region: 'asia' },
  OCE: { label: 'Océanie', region: 'sea' },
  SG: { label: 'Singapour', region: 'sea' },
  TW: { label: 'Taïwan', region: 'sea' },
  VN: { label: 'Vietnam', region: 'sea' },
};

const accountRegion = (region) => (region === 'sea' ? 'asia' : region);

export class RiotError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Limiteur à fenêtres glissantes, calé sur une clé de développement (20/s, 100/2min).
function createLimiter(windows = [[20, 1000], [100, 120000]]) {
  const stamps = [];
  return async function wait() {
    for (;;) {
      const now = Date.now();
      let delay = 0;
      for (const [max, ms] of windows) {
        const recent = stamps.filter((t) => now - t < ms);
        if (recent.length >= max) delay = Math.max(delay, ms - (now - recent[recent.length - max]) + 25);
      }
      if (!delay) break;
      await new Promise((r) => setTimeout(r, delay));
    }
    stamps.push(Date.now());
    while (stamps.length > 200) stamps.shift();
  };
}

// Node renvoie « fetch failed » sans détail : la vraie raison est dans e.cause.
const NET_HINTS = {
  ENOTFOUND: 'nom de domaine introuvable (pas d’Internet, ou DNS bloqué)',
  EAI_AGAIN: 'résolution DNS impossible pour le moment (connexion instable ?)',
  ECONNREFUSED: 'connexion refusée',
  ECONNRESET: 'connexion coupée en cours de route (proxy ou pare-feu ?)',
  ETIMEDOUT: 'délai dépassé (réseau lent ou filtré)',
  UND_ERR_CONNECT_TIMEOUT: 'délai de connexion dépassé (réseau filtré ou VPN ?)',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'certificat HTTPS intercepté par un proxy d’entreprise (Zscaler, Netskope…)',
  SELF_SIGNED_CERT_IN_CHAIN: 'certificat HTTPS intercepté par un proxy d’entreprise (Zscaler, Netskope…)',
  CERT_HAS_EXPIRED: 'certificat HTTPS expiré (horloge de l’ordinateur décalée ?)',
};

export function networkError(e, host) {
  const code = e?.cause?.code ?? e?.code;
  const hint = NET_HINTS[code] ?? e?.cause?.message ?? e?.message;
  const err = new RiotError(`Impossible de joindre ${host} : ${hint}${code ? ` [${code}]` : ''}.`, 502);
  console.error(`[réseau] ${host} →`, code ?? '', e?.cause ?? e);
  return err;
}

export function createRiotClient({ apiKey, dataDir, cache = true }) {
  const limiter = createLimiter();
  const cacheDir = path.join(dataDir, 'cache');

  async function call(url, attempt = 0) {
    await limiter();
    let res;
    try {
      res = await fetch(url, { headers: { 'X-Riot-Token': apiKey } });
    } catch (e) {
      throw networkError(e, new URL(url).host);
    }
    if (res.status === 429 && attempt < 3) {
      const s = Number(res.headers.get('retry-after') ?? 2);
      await new Promise((r) => setTimeout(r, s * 1000));
      return call(url, attempt + 1);
    }
    if (res.status === 401 || res.status === 403)
      throw new RiotError('Clé API Riot invalide ou expirée (les clés de développement expirent toutes les 24 h).', 502);
    if (res.status === 404) throw new RiotError('Introuvable côté Riot.', 404);
    if (!res.ok) throw new RiotError(`Erreur API Riot (${res.status}).`, 502);
    return res.json();
  }

  // Cache disque des réponses brutes (utile en local ; désactivé en production où le disque est éphémère).
  async function cached(name, url) {
    if (!cache) return call(url);
    const f = path.join(cacheDir, `${name}.json`);
    try {
      return JSON.parse(await fs.readFile(f, 'utf8'));
    } catch {}
    const data = await call(url);
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(f, JSON.stringify(data));
    return data;
  }

  async function getAccount(gameName, tagLine, platform) {
    const region = accountRegion(PLATFORMS[platform]?.region ?? 'europe');
    const url = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    try {
      return await call(url);
    } catch (e) {
      if (e.status === 404) throw new RiotError(`Le compte ${gameName}#${tagLine} est introuvable.`, 404);
      throw e;
    }
  }

  /** IDs des parties depuis startTime (ms), de la plus ancienne à la plus récente. */
  async function listMatchIds(player, startTimeMs) {
    const region = PLATFORMS[player.platform]?.region ?? 'europe';
    const startTime = Math.floor(startTimeMs / 1000);
    const ids = [];
    for (let start = 0; start < 500; start += 100) {
      const url = `https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${player.puuid}/ids?startTime=${startTime}&start=${start}&count=100`;
      const page = await call(url);
      ids.push(...page);
      if (page.length < 100) break;
    }
    return ids.reverse();
  }

  async function getMatch(player, matchId) {
    const region = PLATFORMS[player.platform]?.region ?? 'europe';
    const raw = await cached(`match-${matchId}`, `https://${region}.api.riotgames.com/lol/match/v5/matches/${matchId}`);
    return normalizeMatch(raw, player.puuid);
  }

  async function getKilledChampions(player, match) {
    const region = PLATFORMS[player.platform]?.region ?? 'europe';
    const tl = await cached(`timeline-${match.matchId}`, `https://${region}.api.riotgames.com/lol/match/v5/matches/${match.matchId}/timeline`);
    return killedFromTimeline(tl, match);
  }

  return { getAccount, listMatchIds, getMatch, getKilledChampions };
}

export function normalizeMatch(raw, puuid) {
  const info = raw.info;
  const p = info.participants.find((x) => x.puuid === puuid);
  if (!p) return null;
  // Les anciennes parties exprimaient gameDuration en ms
  const gameDuration = info.gameEndTimestamp ? info.gameDuration : Math.round(info.gameDuration / 1000);
  return {
    matchId: raw.metadata.matchId,
    gameCreation: info.gameCreation,
    gameDuration,
    queueId: info.queueId,
    remake: info.participants.some((x) => x.gameEndedInEarlySurrender),
    participantId: p.participantId,
    participants: Object.fromEntries(info.participants.map((x) => [x.participantId, String(x.championId)])),
    teamKills: info.participants.filter((x) => x.teamId === p.teamId).reduce((t, x) => t + (x.kills ?? 0), 0),
    teamDamage: info.participants.filter((x) => x.teamId === p.teamId).reduce((t, x) => t + (x.totalDamageDealtToChampions ?? 0), 0),
    me: {
      championId: String(p.championId),
      championName: p.championName,
      win: !!p.win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damage: p.totalDamageDealtToChampions,
      cs: (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0),
      gold: p.goldEarned,
      largestMultiKill: p.largestMultiKill ?? 0,
      pentaKills: p.pentaKills ?? 0,
    },
  };
}

/** Champions achevés par le joueur (événements CHAMPION_KILL dont il est le tueur). */
export function killedFromTimeline(timeline, match) {
  const killed = [];
  for (const frame of timeline.info.frames) {
    for (const ev of frame.events ?? []) {
      if (ev.type === 'CHAMPION_KILL' && ev.killerId === match.participantId) {
        const champ = match.participants[ev.victimId];
        if (champ) killed.push(champ);
      }
    }
  }
  return [...new Set(killed)];
}
