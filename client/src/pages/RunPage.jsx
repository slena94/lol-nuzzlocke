import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { STATUS, fmtDate, fmtDateTime, useGame, displayName, rankOf, rankLabel, badgeById, QUEUE_MODE_LABEL } from '../game.js';
import StarterPick from '../components/StarterPick.jsx';
import RunMap from '../components/RunMap.jsx';
import ChampionCard from '../components/ChampionCard.jsx';
import Roulette from '../components/Roulette.jsx';
import StatsPanel from '../components/StatsPanel.jsx';
import MatchLog from '../components/MatchLog.jsx';
import SimPanel from '../components/SimPanel.jsx';
import ChampIcon from '../components/ChampIcon.jsx';
import Pokedex from '../components/Pokedex.jsx';
import BadgesPanel from '../components/BadgesPanel.jsx';
import RunNote from '../components/RunNote.jsx';
import Grade from '../components/Grade.jsx';

const TABS = [
  ['team', 'Équipe'],
  ['graveyard', 'Cimetière'],
  ['dex', 'Pokédex'],
  ['badges', 'Badges'],
  ['stats', 'Statistiques'],
  ['log', 'Journal'],
];

export default function RunPage() {
  const { id } = useParams();
  const { dd, rules, config, user } = useGame();
  const [run, setRun] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(() => (location.hash === '#pokedex' ? 'dex' : 'team'));
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const autoSynced = useRef(null);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice((n) => (n === msg ? null : n)), 5000);
  };

  const describeSync = (before, after, sync) => {
    if (sync.throttled) return 'Déjà synchronisé il y a quelques secondes.';
    if (!sync.processed) return 'Aucune nouvelle partie.';
    const newGames = after.gamesPlayed - before.gamesPlayed;
    const parts = [`${sync.processed} partie${sync.processed > 1 ? 's' : ''} analysée${sync.processed > 1 ? 's' : ''}`];
    if (newGames) parts.push(`${newGames} comptée${newGames > 1 ? 's' : ''}`);
    const deaths = after.champions.filter((c) => c.status === 'dead').length - before.champions.filter((c) => c.status === 'dead').length;
    if (deaths) parts.push(`${deaths} mort${deaths > 1 ? 's' : ''}`);
    if (after.stage > before.stage) parts.push(`${rankLabel(before.stage, rules.tiers)} → ${rankLabel(after.stage, rules.tiers)}`);
    const known = new Set(before.champions.map((c) => c.uid));
    const joined = after.champions.filter((c) => !known.has(c.uid) && c.acquired.type === 'capture' && c.status === 'team');
    if (joined.length) parts.push(`◎ ${joined.map((c) => displayName(dd, c)).join(', ')} rejoin${joined.length > 1 ? 'nent' : 't'} l’équipe`);
    const herbs = (after.counters?.herbSaves ?? 0) - (before.counters?.herbSaves ?? 0);
    if (herbs) parts.push(`🌿 ${herbs} Herbe${herbs > 1 ? 's' : ''} rappel utilisée${herbs > 1 ? 's' : ''}`);
    const neglected = after.champions.filter((c) => c.released?.reason === 'neglect').length - before.champions.filter((c) => c.released?.reason === 'neglect').length;
    if (neglected) parts.push(`${neglected} libéré${neglected > 1 ? 's' : ''} par négligence`);
    const newBadges = after.badges.slice(before.badges?.length ?? 0).map((b) => badgeById(config, b.id)).filter(Boolean);
    if (newBadges.length) parts.push(`Badge${newBadges.length > 1 ? 's' : ''} : ${newBadges.map((b) => `${b.icon} ${b.name}`).join(', ')}`);
    return parts.join(' · ');
  };

  const sync = useCallback(
    async (current) => {
      setBusy(true);
      setError(null);
      try {
        // Le serveur traite les parties par lots : on enchaîne tant qu'il en reste (sauf capture en attente).
        let next = current;
        let total = { processed: 0, remaining: 0 };
        for (let i = 0; i < 40; i++) {
          const res = await api.sync(id);
          next = res.run;
          setRun(next);
          total = { ...res.sync, processed: total.processed + res.sync.processed };
          if (!res.sync.remaining || res.sync.waitingCapture || next.pendingCapture || next.status !== 'active') break;
          setNotice(`Synchronisation… ${total.processed} parties analysées, encore ${res.sync.remaining}.`);
        }
        flash(describeSync(current, next, total));
        if (next.pendingCapture) setRouletteOpen(true);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    },
    [id],
  );

  useEffect(() => {
    api
      .run(id)
      .then((r) => {
        setRun(r);
        if (r.pendingCapture) setRouletteOpen(true);
        else if (r.status === 'active' && r.mode === 'riot' && autoSynced.current !== id) {
          autoSynced.current = id;
          sync(r);
        }
      })
      .catch((e) => setError(e.message));
  }, [id, sync]);

  if (error && !run) return <div className="alert">{error}</div>;
  if (!run) return <div className="loading">Chargement du run…</div>;

  if (run.status === 'starter')
    return (
      <StarterPick
        run={run}
        onChoose={async (champId) => {
          try {
            setRun(await api.chooseStarter(id, champId));
          } catch (e) {
            setError(e.message);
          }
        }}
      />
    );

  const team = run.champions.filter((c) => c.status === 'team');
  const dead = run.champions.filter((c) => c.status === 'dead');
  const released = run.champions.filter((c) => c.status === 'released');
  const lastPlayed = [...run.matches].reverse().find((m) => m.counted && team.some((c) => c.uid === m.champUid));
  const leader = team.find((c) => c.uid === lastPlayed?.champUid) ?? team[0] ?? run.champions[0];
  const rank = rankOf(run.stage, rules.tiers);
  const nextTier = rules.tiers[rank.tier + 1];
  const active = run.status === 'active';

  const rename = async (uid, nickname) => {
    try {
      setRun(await api.rename(id, uid, nickname));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="run-page">
      <div className="run-head">
        <div>
          <Link to="/" className="back">
            ← Historique
          </Link>
          <h1>
            {run.player.gameName}
            <span className="tagline">#{run.player.tagLine}</span>
          </h1>
          <div className="run-meta">
            <span className={`status ${STATUS[run.status].cls}`}>{STATUS[run.status].label}</span>
            <span className="rank-chip">{rankLabel(run.stage, rules.tiers)}</span>
            {active && rank.division !== null && nextTier && (
              <span>
                encore {rank.division} victoire{rank.division > 1 ? 's' : ''} avant {nextTier.name}
              </span>
            )}
            {run.derived?.note && (
              <span className="note-chip" title={`Note ${active ? 'provisoire' : 'finale'} du run : ${run.derived.note.score}/100`}>
                Note <Grade letter={run.derived.note.letter} size="sm" />
              </span>
            )}
            <span>{run.gamesPlayed} parties</span>
            <span>{run.derived?.badgeScore ?? 0} pts de badges</span>
            <span>Démarré le {fmtDate(run.startedAt)}</span>
            {run.queueMode && <span className="pill">{QUEUE_MODE_LABEL[run.queueMode]}</span>}
            {run.mode === 'mock' && <span className="pill">Simulation</span>}
          </div>
        </div>
        <div className="run-actions">
          {active && run.mode === 'riot' && (
            <button className="btn btn-primary" disabled={busy} onClick={() => sync(run)}>
              {busy ? 'Synchronisation…' : '⟳ Synchroniser mes parties'}
            </button>
          )}
          {run.pendingCapture && (
            <button className="btn btn-cap" onClick={() => setRouletteOpen(true)}>
              ◎ Capture en attente
            </button>
          )}
          {active && (
            <button
              className="btn btn-ghost"
              onClick={async () => {
                if (confirm('Abandonner ce run ? Il restera dans l’historique.')) setRun(await api.abandon(id));
              }}
            >
              Abandonner
            </button>
          )}
        </div>
      </div>

      {run.lastSyncAt && active && run.mode === 'riot' && <p className="muted small">Dernière synchronisation : {fmtDateTime(run.lastSyncAt)}</p>}
      {notice && <div className="notice">{notice}</div>}
      {error && <div className="alert">{error}</div>}

      {!active && <EndBanner run={run} />}

      <RunMap run={run} leader={leader} />

      {active && run.mode === 'mock' && user.canSimulate && (
        <SimPanel
          run={run}
          busy={busy || !!run.pendingCapture}
          onSimulate={async (body) => {
            setBusy(true);
            setError(null);
            try {
              const before = run;
              const { run: next, sync } = await api.simulate(id, body);
              setRun(next);
              flash(describeSync(before, next, sync));
              if (next.pendingCapture) setRouletteOpen(true);
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      <nav className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
            {k === 'team' && <span className="count">{team.length}/{rules.maxTeam}</span>}
            {k === 'graveyard' && dead.length > 0 && <span className="count bad">{dead.length}</span>}
            {k === 'dex' && <span className="count">{run.derived?.dex.seen ?? 0}</span>}
            {k === 'badges' && <span className="count">{run.badges.length}</span>}
          </button>
        ))}
      </nav>

      {tab === 'team' && (
        <div className="team-grid">
          {team.map((c) => (
            <ChampionCard key={c.uid} champ={c} onRename={rename} highlight={c.uid === leader?.uid} />
          ))}
          {Array.from({ length: rules.maxTeam - team.length }, (_, i) => (
            <div key={`empty-${i}`} className="champ-card empty">
              <span>Emplacement libre</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'graveyard' && (
        <div>
          {dead.length === 0 && released.length === 0 && <p className="muted">Personne n’est encore tombé. Pourvu que ça dure.</p>}
          {dead.length > 0 && (
            <div className="team-grid">
              {dead.map((c) => (
                <ChampionCard key={c.uid} champ={c} onRename={rename} />
              ))}
            </div>
          )}
          {released.length > 0 && (
            <>
              <h3 className="section-title">Relâchés</h3>
              <div className="team-grid">
                {released.map((c) => (
                  <ChampionCard key={c.uid} champ={c} onRename={rename} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'dex' && (
        <Pokedex seen={run.pokedex.seen} killed={run.pokedex.killed} obtained={run.pokedex.obtained} team={team.map((c) => c.championId)} />
      )}
      {tab === 'badges' && <BadgesPanel run={run} />}
      {tab === 'stats' && (
        <>
          <RunNote run={run} final={!active} />
          <StatsPanel run={run} />
        </>
      )}
      {tab === 'log' && <MatchLog run={run} />}

      <RulesBox run={run} />

      {rouletteOpen && (
        <Roulette
          run={run}
          onSpin={async () => {
            const res = await api.spin(id);
            setRun(res.run);
            return res;
          }}
          onResolve={async (body) => {
            const res = await api.resolve(id, body);
            setRun(res.run);
            return res;
          }}
          onDone={async () => {
            setRouletteOpen(false);
            const fresh = await api.run(id);
            setRun(fresh);
            // Reprend le traitement des parties restantes
            if (fresh.status === 'active') sync(fresh);
          }}
        />
      )}
    </div>
  );
}

function EndBanner({ run }) {
  const { dd, rules } = useGame();
  const survivors = run.champions.filter((c) => c.status === 'team');
  const rank = rankLabel(run.stage, rules.tiers);
  const text = {
    won: `Run terminé au sommet : ${rank} !`,
    lost: `Toute l’équipe est tombée. Rang final : ${rank}.`,
    abandoned: `Run abandonné. Rang final : ${rank}.`,
  }[run.status];
  return (
    <div className={`end-banner end-${run.status}`}>
      <strong>{text}</strong>
      <RunNote run={run} final />
      {survivors.length > 0 && (
        <div className="survivors">
          {survivors.map((c) => (
            <span key={c.uid} className="survivor">
              <ChampIcon id={c.championId} size={28} /> {displayName(dd, c)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function RulesBox({ run }) {
  const { rules } = useGame();
  return (
    <details className="rules">
      <summary>Règles du run (résumé)</summary>
      <p className="small">
        Toutes les règles, les badges et les notes sont expliqués sur la page <Link to="/regles">Règles du jeu</Link>.
      </p>
      <ul>
        <li>Starter choisi parmi {rules.startersDrawn} Pokémon tirés au sort.</li>
        <li>
          Seules les parties jouées avec un Pokémon de l’équipe comptent. Une victoire fait monter d’une division (Fer 4 → Fer 3 → Fer 2 → Fer 1 → Bronze 4…) : il faut
          donc 4 victoires par palier. Une défaite tue le Pokémon joué, sans faire descendre.
        </li>
        <li>
          Les {rules.captureFirstSteps} premières étapes sont des games de capture, puis une étape sur {rules.captureEvery} (début de chaque palier). Une
          défaite ne fait pas avancer d’étape : perdre une game de capture laisse sur une game de capture. Si vous gagnez une
          game de capture, un Pokémon que vous avez achevé (dernier coup) peut rejoindre l’équipe ; s’il y en a plusieurs, la roulette choisit. Une game de
          capture perdue ne permet aucune capture. Les Pokémon déjà obtenus pendant le run
          (même morts) ne sont pas capturables.
        </li>
        <li>
          Obéissance : {rules.maxObedience} au départ, −1 pour le Pokémon joué, +1 pour les autres membres de l’équipe (max {rules.maxObedience}). À 0, le
          Pokémon désobéit : la partie est ignorée.
        </li>
        <li>Une partie avec un Pokémon hors équipe est une partie de repos : elle ne compte pas, mais toute l’équipe regagne 1 d’obéissance.</li>
        <li>
          Niveau : chaque Pokémon commence au niveau {rules.startLevel} et gagne un niveau par victoire. Tous les {rules.herbEvery} niveaux, il reçoit une Herbe
          rappel (une seule à la fois) : à sa prochaine défaite, il survit et l’herbe est consommée.
        </li>
        <li>
          Négligence : +1 à chaque partie comptée jouée sans ce Pokémon, remise à 0 quand il joue. À {rules.neglectLimit}, il quitte l’équipe.
        </li>
        <li>
          Mode du run : seules les parties {run?.queueMode === 'normal' ? 'normales (Draft, Aveugle, Partie rapide)' : run?.queueMode === 'ranked' ? 'classées (Solo/Duo, Flex)' : 'de la Faille'} comptent.
        </li>
        <li>
          Chaque partie comptée reçoit une note (S+ à D) calculée sur le KDA, la participation aux kills, la part des dégâts, les CS/min et la victoire. La note du run
          combine le rang atteint (40), la moyenne des parties (25), les badges (20) et le taux de victoire (15).
        </li>
        <li>Équipe de {rules.maxTeam} Pokémon maximum. Remakes et modes hors Faille de l’invocateur (ARAM, Arena…) sont ignorés.</li>
        <li>
          {rules.tiers.at(-1).name} n’a pas de fin : on y cumule les victoires. Le run ne s’arrête que lorsque toute l’équipe est morte (ou en cas d’abandon).
        </li>
      </ul>
    </details>
  );
}
