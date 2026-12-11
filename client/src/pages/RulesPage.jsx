import { Link } from 'react-router-dom';
import { rankLabel, stepsToTop } from '../game.js';

const QUEUE_NAMES = { 400: 'Draft', 420: 'Classée Solo/Duo', 430: 'Aveugle', 440: 'Classée Flex', 490: 'Partie rapide', 700: 'Clash' };

/**
 * Règles du jeu, lisibles sans compte. Les chiffres viennent de la configuration du serveur
 * (/api/config) : si une règle change, cette page suit.
 */
export default function RulesPage({ config, loggedIn }) {
  const r = config.rules;
  const tiers = r.tiers;
  const toTop = stepsToTop(tiers);
  const top = tiers.at(-1).name;
  const captureList = [...Array.from({ length: r.captureFirstSteps }, (_, i) => i + 1), ...[1, 2, 3].map((k) => r.captureFirstSteps + k * r.captureEvery)];
  const herbLevels = [1, 2, 3].map((k) => k * r.herbEvery);

  const sections = [
    ['bref', 'En bref'],
    ['demarrer', 'Démarrer un run'],
    ['parties', 'Quelles parties comptent'],
    ['rang', 'Victoires, défaites et rang'],
    ['captures', 'Captures'],
    ['equipe', 'L’équipe'],
    ['obeissance', 'Obéissance'],
    ['negligence', 'Négligence'],
    ['niveaux', 'Niveaux et Herbe rappel'],
    ['fin', 'Fin du run'],
    ['notes', 'Notes'],
    ['badges', 'Badges'],
    ['pokedex', 'Pokédex'],
    ['classements', 'Classements'],
    ['site', 'Utiliser le site'],
    ['faq', 'Questions fréquentes'],
  ];

  return (
    <div className="rules-page">
      <aside className="rules-toc">
        <strong>Sommaire</strong>
        <ol>
          {sections.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ol>
        {!loggedIn && (
          <Link to="/" className="btn btn-primary btn-sm">
            Se connecter / s’inscrire
          </Link>
        )}
      </aside>

      <article className="rules-doc">
        {loggedIn && (
          <Link to="/" className="back">
            ← Historique
          </Link>
        )}
        <h1>Règles du Nuzlocke de la Faille</h1>
        <p className="lead">
          Un Nuzlocke est un défi venu de Pokémon : on ne joue qu’avec les créatures attrapées en chemin, et celles qui tombent au combat sont perdues pour
          toujours. Ici, vos <b>Pokémon</b> sont les champions de League of Legends, et les combats sont vos vraies parties. Le site lit vos parties via l’API officielle de
          Riot et applique les règles automatiquement.
        </p>

        <section id="bref" className="rules-summary">
          <h2>En bref</h2>
          <ul>
            <li>
              Vous commencez avec <b>1 Pokémon</b>, choisi parmi {r.startersDrawn} tirés au sort.
            </li>
            <li>
              Vous ne pouvez jouer <b>que les Pokémon de votre équipe</b> ({r.maxTeam} maximum).
            </li>
            <li>
              <b>Défaite = le Pokémon joué meurt</b>, définitivement.
            </li>
            <li>
              <b>Victoire = +1 division</b> : de Fer 4 jusqu’à {top}, {toTop} victoires plus loin.
            </li>
            <li>
              <b>Games de capture</b> : si vous les gagnez, un Pokémon que vous avez tué peut rejoindre l’équipe.
            </li>
            <li>
              Un Pokémon joué trop souvent <b>désobéit</b> ; un Pokémon jamais joué <b>s’en va</b>.
            </li>
            <li>
              Le run s’arrête quand <b>toute l’équipe est morte</b>.
            </li>
          </ul>
        </section>

        <section id="demarrer">
          <h2>Démarrer un run</h2>
          <ol>
            <li>
              Sur la page d’accueil, indiquez le <b>compte LoL</b> avec lequel vous allez jouer (Riot ID, par exemple <code>Faker#KR1</code>) et son
              serveur. Vous pouvez lancer des runs avec des comptes LoL différents.
            </li>
            <li>
              Choisissez le <b>mode de jeu</b> du run : seules les parties de ce mode compteront.
              <ul>
                {Object.entries(r.queueModes).map(([k, m]) => (
                  <li key={k}>
                    <b>{m.label}</b> : {m.queues.map((q) => QUEUE_NAMES[q] ?? `file ${q}`).join(', ')}.
                  </li>
                ))}
              </ul>
            </li>
            <li>
              Le site tire <b>{r.startersDrawn} Pokémon au hasard</b>. Vous en choisissez un : c’est votre <b>starter</b>, votre seul Pokémon au départ.
            </li>
            <li>Les parties jouées avant le choix du starter ne comptent pas. Jouez ensuite normalement, puis revenez synchroniser.</li>
          </ol>
        </section>

        <section id="parties">
          <h2>Quelles parties comptent</h2>
          <p>Chaque partie trouvée sur votre compte depuis le début du run est classée dans une de ces catégories :</p>
          <div className="table-wrap">
            <table className="stats-table rules-table">
              <thead>
                <tr>
                  <th>Situation</th>
                  <th>Ce qui se passe</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <b>Partie comptée</b> : bon mode de jeu, Pokémon vivant de votre équipe, obéissance supérieure à 0
                  </td>
                  <td>Toutes les règles s’appliquent : rang, mort, capture, obéissance, négligence, niveau, note, badges.</td>
                </tr>
                <tr>
                  <td>
                    <b>Partie de repos</b> : bon mode de jeu, mais Pokémon hors de votre équipe (jamais obtenu, mort ou relâché)
                  </td>
                  <td>Ne compte pas, mais toute l’équipe regagne 1 point d’obéissance.</td>
                </tr>
                <tr>
                  <td>
                    <b>Désobéissance</b> : Pokémon de l’équipe dont l’obéissance est à 0
                  </td>
                  <td>Partie ignorée : ni victoire, ni mort.</td>
                </tr>
                <tr>
                  <td>
                    <b>Partie ignorée</b> : autre mode de jeu (ARAM, Arena, l’autre mode que celui du run…) ou remake (moins de {Math.round(r.minGameDurationSec / 60)}{' '}
                    minutes)
                  </td>
                  <td>Aucun effet.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Les parties comptées sont numérotées (partie n°1, n°2…) dans le journal. Les games de capture, elles, dépendent de l’étape (la division à
            gagner), pas du nombre de parties.
          </p>
        </section>

        <section id="rang">
          <h2>Victoires, défaites et rang</h2>
          <ul>
            <li>
              <b>Victoire</b> : vous montez d’une division. Fer 4 → Fer 3 → Fer 2 → Fer 1 → Bronze 4… Il faut donc <b>4 victoires par palier</b>. Chaque
              division à gagner est une <b>étape</b> : étape 1 = Fer 4, étape 2 = Fer 3, étape 5 = Bronze 4…
            </li>
            <li>
              <b>Défaite</b> : le Pokémon joué <b>meurt</b> et va au cimetière. Votre rang ne descend pas et vous <b>restez sur la même étape</b>.
            </li>
            <li>
              Paliers : {tiers.map((t) => t.name).join(' → ')}. {top} est atteint après <b>{toTop} victoires</b> et <b>n’a pas de fin</b> : on y cumule les
              victoires (« {rankLabel(toTop + 5, tiers)} »).
            </li>
          </ul>
        </section>

        <section id="captures">
          <h2>Captures</h2>
          <ul>
            <li>
              Les games de capture se comptent en <b>étapes</b> (voir ci-dessus) : les <b>{r.captureFirstSteps} premières étapes</b>, puis{' '}
              <b>une étape sur {r.captureEvery}</b>, soit les étapes {captureList.join(', ')}… ({captureList
                .slice(r.captureFirstSteps)
                .map((st) => rankLabel(st - 1, tiers))
                .join(', ')}
              …). La carte du run indique quand arrive la prochaine.
            </li>
            <li>
              Comme une défaite ne fait pas avancer d’étape, <b>perdre une game de capture vous laisse sur une game de capture</b> : vous retentez jusqu’à
              la gagner.
            </li>
            <li>
              Il faut <b>gagner</b> la game de capture. Chaque Pokémon que <b>vous avez achevé</b> (dernier coup, pas les assistances) devient alors
              capturable.
            </li>
            <li>
              <b>Game de capture perdue = aucune capture</b>, même si vous avez tué des Pokémon. Ces kills comptent quand même dans votre Pokédex.
            </li>
            <li>
              Un Pokémon <b>déjà obtenu pendant le run</b> n’est pas capturable, même s’il est mort ou relâché depuis : chaque Pokémon ne s’attrape qu’une
              fois par run.
            </li>
            <li>
              <b>Un seul</b> Pokémon capturable : il rejoint l’équipe directement. <b>Plusieurs</b> : une <b>roulette</b> tire celui qui vous rejoint.
            </li>
            <li>Aucun kill, ou seulement des Pokémon déjà obtenus : pas de capture cette fois.</li>
            <li>Un Pokémon capturé arrive avec une obéissance de {r.maxObedience}, au niveau {r.startLevel}, sans négligence.</li>
          </ul>
        </section>

        <section id="equipe">
          <h2>L’équipe</h2>
          <ul>
            <li>
              <b>{r.maxTeam} Pokémon maximum</b>. Si l’équipe est pleine lors d’une capture, vous choisissez qui <b>relâcher</b> pour faire de la place,
              ou vous laissez partir le nouveau.
            </li>
            <li>Un Pokémon relâché quitte définitivement le run (on ne peut pas le recapturer).</li>
            <li>Vous pouvez <b>renommer</b> vos Pokémon (leur donner un surnom) : cliquez sur leur nom dans leur carte.</li>
          </ul>
        </section>

        <section id="obeissance">
          <h2>Obéissance</h2>
          <ul>
            <li>
              Chaque Pokémon a une obéissance de <b>0 à {r.maxObedience}</b> (au départ : {r.maxObedience}).
            </li>
            <li>
              À chaque partie comptée : <b>−1</b> pour le Pokémon joué, <b>+1</b> pour chaque autre membre de l’équipe (sans dépasser {r.maxObedience}).
            </li>
            <li>
              À <b>0</b>, le Pokémon <b>désobéit</b> : une partie jouée avec lui est ignorée. Jouez d’autres Pokémon, ou faites une partie de repos, pour le
              calmer.
            </li>
          </ul>
          <p className="example">
            Exemple : avec seulement votre starter, après {r.maxObedience} parties d’affilée il tombe à 0. Une partie de repos avec n’importe quel Pokémon
            hors équipe lui rend 1 point.
          </p>
        </section>

        <section id="negligence">
          <h2>Négligence</h2>
          <ul>
            <li>Chaque Pokémon de l’équipe a une note de négligence, à 0 au départ.</li>
            <li>
              À chaque partie comptée <b>jouée avec un autre Pokémon</b>, elle augmente de 1. Elle revient à 0 dès que vous jouez ce Pokémon. Les parties de
              repos ne l’augmentent pas.
            </li>
            <li>
              À <b>{r.neglectLimit}</b>, le Pokémon se sent abandonné et <b>quitte l’équipe</b> (relâché). La barre devient rouge quand il approche de la
              limite.
            </li>
          </ul>
        </section>

        <section id="niveaux">
          <h2>Niveaux et Herbe rappel</h2>
          <ul>
            <li>
              Chaque Pokémon commence au <b>niveau {r.startLevel}</b> et gagne <b>1 niveau par victoire</b> avec lui.
            </li>
            <li>
              Aux niveaux <b>{herbLevels.join(', ')}…</b>, il reçoit une <b>Herbe rappel</b> 🌿, s’il n’en a pas déjà une : elles ne se cumulent pas.
            </li>
            <li>
              À sa prochaine <b>défaite</b>, l’herbe est consommée et <b>le Pokémon survit</b>. La défaite compte quand même (pas de division gagnée).
            </li>
          </ul>
        </section>

        <section id="fin">
          <h2>Fin du run</h2>
          <ul>
            <li>
              Le run est <b>perdu</b> quand plus aucun Pokémon n’est vivant dans l’équipe.
            </li>
            <li>Comme {top} n’a pas de fin, le but est d’aller le plus loin possible.</li>
            <li>Vous pouvez aussi abandonner un run : il reste dans votre historique.</li>
          </ul>
        </section>

        <section id="notes">
          <h2>Notes</h2>
          <h3>Note de partie</h3>
          <p>
            Chaque partie comptée reçoit une note sur 100, convertie en lettre. L’API de Riot ne fournit pas la note affichée dans le client du jeu : le site
            calcule la sienne.
          </p>
          <div className="table-wrap">
            <table className="stats-table rules-table">
              <tbody>
                <tr>
                  <td>KDA, (kills + assistances) / morts, plein à 5</td>
                  <td>30 pts</td>
                </tr>
                <tr>
                  <td>Participation aux kills de l’équipe, pleine à 70 %</td>
                  <td>20 pts</td>
                </tr>
                <tr>
                  <td>Part des dégâts infligés par votre équipe aux adversaires, pleine à 30 %</td>
                  <td>20 pts</td>
                </tr>
                <tr>
                  <td>CS par minute, plein à 8</td>
                  <td>15 pts</td>
                </tr>
                <tr>
                  <td>Victoire</td>
                  <td>15 pts</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            Lettres :{' '}
            {config.grades.map((g, i) => (
              <span key={g.letter}>
                <b>{g.letter}</b> {g.min > 0 ? `≥ ${g.min}` : `< ${config.grades[i - 1].min}`}
                {i < config.grades.length - 1 ? ' · ' : ''}
              </span>
            ))}
          </p>
          <h3>Note du run</h3>
          <p>Une note sur 100, provisoire pendant le run et finale à la fin, qui sert aussi au classement :</p>
          <ul>
            <li>
              <b>Rang atteint</b> : 40 pts (le maximum à {top} + 4 victoires)
            </li>
            <li>
              <b>Qualité moyenne des parties</b> : 25 pts
            </li>
            <li>
              <b>Badges</b> : 20 pts (le maximum à 400 points de badges)
            </li>
            <li>
              <b>Taux de victoire</b> : 15 pts
            </li>
          </ul>
        </section>

        <section id="badges">
          <h2>Badges</h2>
          <p>
            {config.badges.length} badges à débloquer, chacun <b>une fois par run</b>. Les points dépendent de la difficulté et alimentent la note du run
            (total possible : {config.maxBadgeScore} points).
          </p>
          {Object.entries(config.badgeCategories).map(([cat, label]) => (
            <div key={cat}>
              <h3>{label}</h3>
              <ul className="rules-badges">
                {config.badges
                  .filter((b) => b.cat === cat)
                  .map((b) => (
                    <li key={b.id}>
                      <span className="badge-icon">{b.icon}</span>
                      <span>
                        <b>{b.name}</b> : {b.desc}
                      </span>
                      <span className="badge-pts">{b.points} pts</span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </section>

        <section id="pokedex">
          <h2>Pokédex</h2>
          <p>Chaque run a son Pokédex, et un Pokédex global cumule tous vos runs. Un Pokémon peut être :</p>
          <ul>
            <li>
              <b>Vu</b> : présent dans une de vos parties comptées, allié ou adversaire.
            </li>
            <li>
              <b>Tué</b> : achevé par vous au moins une fois (avec le nombre de fois).
            </li>
            <li>
              <b>Obtenu</b> : votre starter (★) ou un Pokémon capturé (◎).
            </li>
            <li>
              <b>Dans l’équipe</b> : actuellement dans votre équipe (♥).
            </li>
          </ul>
        </section>

        <section id="classements">
          <h2>Classements</h2>
          <ul>
            <li>
              Top 10 des runs selon trois critères : <b>Pokémon découverts</b> (vus), <b>Pokémon capturés</b> et <b>note du run</b>.
            </li>
            <li>
              Top 10 des <b>Pokémon au plus haut niveau</b>, avec leur surnom et le nom de leur dresseur. À égalité de niveau : le plus de victoires, puis
              le moins de parties jouées. Les Pokémon jamais joués ne sont pas classés.
            </li>
            <li>
              <b>Mes runs</b> : vos 10 meilleurs runs. <b>Tous les joueurs</b> : les 10 meilleurs du site. Le <b>nom de dresseur</b> est celui du compte LoL utilisé pour le run.
            </li>
            <li>À égalité, la note du run départage, puis le rang atteint. Les runs en mode simulation ne comptent pas dans le classement commun.</li>
          </ul>
        </section>

        <section id="site">
          <h2>Utiliser le site</h2>
          <ul>
            <li>
              <b>Synchroniser</b> : après avoir joué, ouvrez votre run (la synchronisation est automatique à l’ouverture) ou cliquez sur « Synchroniser mes
              parties ». Les parties sont traitées dans l’ordre où vous les avez jouées.
            </li>
            <li>
              <b>Capture en attente</b> : la synchronisation s’arrête sur une roulette ou un choix d’équipe pleine. Une fois résolu, elle reprend toute seule.
            </li>
            <li>Un même run ne peut pas être resynchronisé plus d’une fois toutes les 20 secondes (la clé API Riot est partagée par tous les joueurs).</li>
            <li>
              <b>Mot de passe oublié</b> : sur l’écran de connexion, utilisez le lien par e-mail (si disponible) ou votre <b>code de secours</b>, donné à
              l’inscription. Vous pouvez en générer un nouveau dans « Mon compte ».
            </li>
          </ul>
        </section>

        <section id="faq">
          <h2>Questions fréquentes</h2>
          <details>
            <summary>J’ai joué avant de choisir mon starter, est-ce que ça compte ?</summary>
            <p>Non. Seules les parties commencées après le choix du starter sont prises en compte.</p>
          </details>
          <details>
            <summary>J’ai joué un Pokémon qui n’est pas dans mon équipe.</summary>
            <p>
              C’est une partie de repos : elle ne compte ni pour le rang ni pour la mort, mais tous vos Pokémon regagnent 1 point d’obéissance. Pratique quand
              ils sont fatigués.
            </p>
          </details>
          <details>
            <summary>J’ai fait une ARAM ou une partie de l’autre mode de jeu.</summary>
            <p>Elle est ignorée. Seules les files du mode choisi au début du run comptent.</p>
          </details>
          <details>
            <summary>Ma partie a été remake.</summary>
            <p>Elle est ignorée, quel que soit le résultat.</p>
          </details>
          <details>
            <summary>J’ai perdu une game de capture alors que j’avais tué des Pokémon.</summary>
            <p>Pas de capture : seule une victoire permet de capturer. Les Pokémon tués sont tout de même ajoutés à votre Pokédex.</p>
          </details>
          <details>
            <summary>J’ai tué un Pokémon déjà mort dans mon run, puis-je le recapturer ?</summary>
            <p>Non : un Pokémon ne peut être obtenu qu’une fois par run, même s’il est mort ou a été relâché.</p>
          </details>
          <details>
            <summary>Mon Pokémon a une Herbe rappel et je perds : que se passe-t-il ?</summary>
            <p>Il survit et l’herbe disparaît. Vous ne gagnez pas de division, et il faudra atteindre le prochain palier de niveaux pour en avoir une autre.</p>
          </details>
          <details>
            <summary>Puis-je avoir plusieurs runs en même temps ?</summary>
            <p>
              Oui, y compris avec des comptes LoL différents. Attention : deux runs sur le même compte LoL compteraient les mêmes parties.
            </p>
          </details>
          <details>
            <summary>Mes parties n’apparaissent pas.</summary>
            <p>
              L’API de Riot peut mettre quelques minutes à publier une partie terminée. Réessayez un peu plus tard. Vérifiez aussi que le run utilise le bon
              compte LoL et le bon mode de jeu.
            </p>
          </details>
        </section>
      </article>
    </div>
  );
}
