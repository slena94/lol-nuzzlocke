// Classements des runs : champions découverts (vus), champions capturés, note du run.
import { ensureRun, withDerived, rankOf } from './rules.js';

export const CRITERIA = {
  seen: { label: 'Champions découverts', value: (r) => r.derived.dex.seen },
  captured: { label: 'Champions capturés', value: (r) => r.derived.dex.captured },
  note: { label: 'Note du run', value: (r) => r.derived.note.score },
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

  const out = {};
  for (const [key, c] of Object.entries(CRITERIA)) {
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
