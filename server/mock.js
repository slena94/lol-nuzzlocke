// Fournisseur simulé : même interface que le client Riot, parties générées à la demande.
// Les parties simulées sont stockées dans la base (table mock_matches).
export function createMockProvider({ db }) {
  async function addMatch(player, { championId, win, kills, allChampionIds, queueId = 420, remake = false }) {
    const pool = allChampionIds.filter((id) => id !== String(championId));
    const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    const enemies = Array.from({ length: 5 }, pick);
    const allies = Array.from({ length: 4 }, pick);
    const killCount = kills ?? Math.floor(Math.random() * 7);
    const killEvents = Array.from({ length: killCount }, () => 6 + Math.floor(Math.random() * 5)); // victimes 6..10
    const participants = { 1: String(championId) };
    allies.forEach((c, i) => (participants[i + 2] = c));
    enemies.forEach((c, i) => (participants[i + 6] = c));
    const duration = remake ? 200 : 1300 + Math.floor(Math.random() * 1100);
    const damage = 8000 + Math.floor(Math.random() * 30000);
    const assists = Math.floor(Math.random() * 12);
    const multi = killCount >= 5 && Math.random() < 0.15 ? 5 : killCount >= 4 && Math.random() < 0.25 ? 4 : killCount >= 3 && Math.random() < 0.4 ? 3 : Math.min(killCount, 2);
    const m = {
      matchId: `MOCK_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
      gameCreation: Date.now(),
      gameDuration: duration,
      queueId,
      remake,
      participantId: 1,
      participants,
      killEvents,
      teamKills: killCount + assists + Math.floor(Math.random() * 10),
      teamDamage: damage * (3 + Math.random() * 2.5),
      me: {
        championId: String(championId),
        win: !!win,
        kills: killCount,
        deaths: Math.floor(Math.random() * 8) + (win ? 0 : 2),
        assists,
        damage,
        largestMultiKill: multi,
        cs: Math.floor(duration / 60) * (4 + Math.floor(Math.random() * 4)),
        gold: 7000 + Math.floor(Math.random() * 9000),
      },
    };
    await db.mock.add(m, player.puuid);
    return m;
  }

  return {
    addMatch,
    async getAccount(gameName, tagLine) {
      return { puuid: `mock-${Buffer.from(`${gameName}#${tagLine}`).toString('hex')}-${Date.now()}`, gameName, tagLine };
    },
    async listMatchIds(player, startTimeMs) {
      return (await db.mock.list(player.puuid, startTimeMs)).map((m) => m.matchId);
    },
    async getMatch(player, matchId) {
      return db.mock.get(matchId);
    },
    async getKilledChampions(player, match) {
      return [...new Set(match.killEvents.map((v) => match.participants[v]))];
    },
  };
}
