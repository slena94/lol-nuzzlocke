// Classements : runs (champions découverts, capturés, note du run) et champions (niveau le plus élevé).
import { ensureRun, withDerived, rankOf } from './rules.js';

export const CRITERIA = {
  seen: { label: 'Pokémon découverts', value: (r) => r.derived.dex.seen },
  captured: { label: 'Pokémon capturés', value: (r) => r.derived.dex.captured },
  note: { label: 'Note du run', value: (r) => r.derived.note.score },
  levels: { label: 'Niveau des Pokémon' }, // classement de Pokémon (champions), pas de runs : voir championBoard
};

const LIMIT = 10;

/**
 * rows = [{ run, userId }]
 * scope 'me' : runs de l'utilisateur (simulation comprise, signalée) ; 'global' : runs réels de tous les joueurs.
 * Ne renvoie jamais d'adresse e-mail, ni l'identifiant des runs des autres joueurs.
 */
export function buildLeaderboards(rows, { scope, viewerId }) {
  const runs = rows
    .map((row) => ({ ...row, run: withDerived(ensureRun(row.run)) }))
    .filter(({ run }) => run.status !== 'starter' && run.gamesPlayed > 0)
    .filter(({ run }) => scope === 'me' || run.mode !== 'mock');

  const out = { levels: championBoard(runs, viewerId) };
  for (const [key, c] of Object.entries(CRITERIA)) {
    if (key === 'levels') continue;
    out[key] = runs
      .slice()
      .sort(
        (a, b) =>
          c.value(b.run) - c.value(a.run) || // critère principal
          b.run.derived.note.score - a.run.derived.note.score || // puis la note
          b.run.stage - a.run.stage || // puis le rang atteint
          String(a.run.startedAt).localeCompare(String(b.run.startedAt)), // puis le plus ancien
      )
      .slice(0, LIMIT)
      .map(({ run, userId }, i) => {
        const mine = userId === viewerId;
        return {
          position: i + 1,
          value: c.value(run),
          mine,
          runId: mine ? run.id : null,
          // Le joueur est identifié par le compte LoL utilisé pour le run.
          player: run.player.gameName,
          riotId: `${run.player.gameName}#${run.player.tagLine}`,
          status: run.status,
          simulation: run.mode === 'mock',
          rank: rankOf(run.stage).label,
          gamesPlayed: run.gamesPlayed,
          seen: run.derived.dex.seen,
          captured: run.derived.dex.captured,
          note: { score: run.derived.note.score, letter: run.derived.note.letter },
          startedAt: run.startedAt,
        };
      });
  }
  return out;
}

const CHAMP_STATUS_ORDER = { team: 0, dead: 1, released: 2 };

/**
 * Top 10 des champions au plus haut niveau, tous runs confondus.
 * À égalité : le plus de victoires, puis le moins de parties, puis encore dans l'équipe.
 */
function championBoard(runs, viewerId) {
  const all = [];
  for (const { run, userId } of runs) {
    for (const c of run.champions) {
      if (!c.stats.games) continue; // jamais joué : pas classé
      all.push({ run, userId, c });
    }
  }
  return all
    .sort(
      (a, b) =>
        b.c.level - a.c.level ||
        b.c.stats.wins - a.c.stats.wins ||
        a.c.stats.games - b.c.stats.games ||
        CHAMP_STATUS_ORDER[a.c.status] - CHAMP_STATUS_ORDER[b.c.status] ||
        String(a.run.startedAt).localeCompare(String(b.run.startedAt)),
    )
    .slice(0, LIMIT)
    .map(({ run, userId, c }, i) => {
      const mine = userId === viewerId;
      return {
        position: i + 1,
        value: c.level,
        mine,
        runId: mine ? run.id : null,
        championId: c.championId,
        nickname: c.nickname,
        level: c.level,
        herb: !!c.herb,
        championStatus: c.status,
        origin: c.acquired.type,
        wins: c.stats.wins,
        losses: c.stats.losses,
        games: c.stats.games,
        player: run.player.gameName,
        riotId: `${run.player.gameName}#${run.player.tagLine}`,
        simulation: run.mode === 'mock',
        status: run.status,
        rank: rankOf(run.stage).label,
      };
    });
}
