# Nuzlocke de la Faille

Un Nuzlocke challenge pour League of Legends. Sur le site, les champions sont appelés **Pokémon** (le Nuzlocke vient de Pokémon). Le site lit vos parties via l'API Riot et applique les règles automatiquement : starter tiré au sort, mort définitive, captures à la roulette, obéissance et montée en classement, de Fer 4 à Challenger.

## Démarrage rapide (en local)

```bash
npm install
cp .env.example .env      # puis collez votre clé dans RIOT_API_KEY
npm run dev               # API sur :3001 + interface sur http://localhost:5173
```

Au premier lancement, créez un compte sur la page d'accueil avec le code d'invitation local **`nuzlocke-dev`** (affiché aussi dans le terminal). En local, les données vont dans `data/nuzlocke.db`, et les e-mails de réinitialisation s'affichent dans le terminal.

**Récupérer vos runs d'avant les comptes** (fichiers `data/runs/*.json`) : créez votre compte sur le site, puis

```bash
npm run import-runs -- vous@exemple.fr data/runs
```

Sans clé API, le site fonctionne en **mode simulation** : un panneau permet de générer des victoires et des défaites pour tester les règles.

Tests : `npm test` (règles du jeu + API, comptes et isolation entre utilisateurs).

## Mise en ligne

Voir **[DEPLOIEMENT.md](DEPLOIEMENT.md)** : GitHub + Vercel (site) + Turso (base de données) + Brevo (e-mails, optionnel). Tout est gratuit et sans carte bancaire.

## Comptes

- Un compte = une adresse e-mail + un mot de passe (8 caractères minimum, haché avec scrypt, jamais stocké en clair).
- Chaque compte ne voit que **ses propres runs**, et peut lancer des runs avec autant de comptes Riot qu'il veut.
- Session dans un cookie signé (`HttpOnly`, `SameSite=Lax`, `Secure` en ligne), valable 30 jours. Changer de mot de passe déconnecte les autres appareils.
- « Mon compte » : mot de passe, code de secours, suppression du compte et de tous ses runs.

## Règles du jeu

La page **`/regles`** (« Règles » dans le menu, « Lire les règles du jeu » sur l'écran de connexion) explique tout le défi aux joueurs, sans avoir besoin d'un compte. Ses chiffres viennent de la configuration du serveur (`RULES`, badges, barèmes) : modifier une règle dans `server/rules.js` met la page à jour.

## Classements

Page « Classements » : top 10 des runs selon trois critères, **champions découverts** (vus en partie), **champions capturés** et **note du run**, plus un top 10 des **Pokémon au plus haut niveau** (surnom du Pokémon et nom du dresseur).
- **Mes runs** : vos runs, simulations comprises (signalées) ; un clic ouvre le run.
- **Tous les joueurs** : les runs réels de tout le site (les simulations sont exclues), identifiés par leur nom de dresseur (le compte LoL utilisé pour le run). Les e-mails n'y apparaissent jamais.
- À égalité : la note du run départage, puis le rang atteint, puis le run le plus ancien.
- **Inscription sur invitation obligatoire.** Le code est stocké en base ; `INVITE_CODE` fixe le code de départ, puis les administrateurs le changent dans « Mon compte », qui fournit aussi un lien d'invitation pré-rempli.
- **Mot de passe oublié, en autonomie** :
  - lien par e-mail (si SMTP est configuré), valable 1 h et à usage unique ;
  - code de secours donné à l'inscription (format `XXXX-XXXX-XXXX-XXXX`), remplacé après chaque usage, régénérable dans « Mon compte ».
- Dépannage de dernier recours : `npm run reset-password -- email NouveauMotDePasse`.
- Protections : limitation des tentatives stockée en base (connexion, codes de secours, demandes d'e-mail), vérification de l'origine des requêtes, en-têtes de sécurité (`helmet`), simulation réservée aux administrateurs en ligne (`ADMIN_EMAILS`).

| Variable | Rôle |
|---|---|
| `RIOT_API_KEY` | Clé API Riot (vide = simulation uniquement) |
| `DATABASE_URL` / `DATABASE_AUTH_TOKEN` | Base Turso en ligne (vide = fichier local) |
| `SESSION_SECRET` | Signature des sessions, obligatoire en ligne (`npm run secret`) |
| `INVITE_CODE` | Code d'invitation de départ (obligatoire en ligne, 6 caractères min.) |
| `ADMIN_EMAILS` | Administrateurs, séparés par des virgules |
| `ALLOW_SIMULATION` | `true` pour ouvrir la simulation à tous en ligne |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `MAIL_FROM` | Envoi des liens « mot de passe oublié » (Brevo…) |
| `APP_URL` | Adresse publique du site, pour les liens envoyés (déduite automatiquement sinon) |

## Clé API Riot

1. Connectez-vous sur https://developer.riotgames.com avec votre compte Riot.
2. Copiez la *Development API Key* dans `.env`. **Elle expire toutes les 24 h** : il faut la régénérer puis redémarrer le serveur.
3. Pour un usage durable, demandez une *Personal API Key* (usage perso, sans expiration quotidienne). Pour un site public ouvert à d'autres joueurs, il faut une *Production API Key*, que Riot accorde après examen du projet.

La clé reste côté serveur : elle n'est jamais envoyée au navigateur. Le serveur respecte les limites de débit d'une clé de développement ou personnelle (20 req/s, 100 req/2 min), partagées entre tous les joueurs du site ; un run ne peut être synchronisé qu'une fois toutes les 20 secondes. En local, les réponses brutes sont gardées en cache dans `data/cache/`.

Endpoints utilisés :
- `account/v1/accounts/by-riot-id` : Riot ID vers PUUID
- `match/v5/matches/by-puuid/{puuid}/ids` : parties depuis le début du run
- `match/v5/matches/{id}` : résultat, champion joué, stats
- `match/v5/matches/{id}/timeline` : qui a tué qui, lu pour chaque partie comptée (Pokédex, badges, captures)
- Data Dragon (CDN public) : liste des champions en français et portraits

## Règles appliquées

| Règle | Implémentation |
|---|---|
| Starter | 3 champions tirés au sort, vous en gardez un. Les parties jouées avant ce choix ne comptent pas. |
| Partie comptée | Une partie de la Faille (Draft, Solo/Duo, Flex, Aveugle, Partie rapide, Clash) jouée avec un champion vivant de l'équipe. |
| Défaite | Le champion joué meurt. Le rang ne bouge pas. |
| Victoire | Une division de plus : Fer 4 → Fer 3 → Fer 2 → Fer 1 → Bronze 4… Il faut donc 4 victoires par palier (Fer, Bronze, Argent, Or, Platine, Émeraude, Diamant, Maître, Grand Maître). Seule une victoire fait avancer ; une défaite ne fait pas descendre. |
| Games de capture | Comptées en **étapes** (étape n = n-ième division à gagner : 1 = Fer 4, 2 = Fer 3…). Étapes 1 à 5, puis une sur 4 : 9, 13, 17… (Argent 4, Or 4, Platine 4…). Une défaite ne fait pas avancer d'étape : perdre une game de capture laisse sur une game de capture. |
| Capture | Les champions que **vous** avez achevés (dernier coup, d'après la timeline) sont candidats. S'il y en a plusieurs, la roulette choisit ; s'il n'y en a qu'un, il rejoint l'équipe directement. Un champion déjà obtenu pendant le run, même mort ou relâché, n'est pas capturable. **Il faut gagner la game de capture** : en cas de défaite, aucune capture (les champions tués comptent quand même au Pokédex). |
| Équipe pleine (6) | Après la roulette, vous relâchez un membre pour faire de la place ou vous laissez partir le nouveau. |
| Obéissance | 5 au départ. −1 pour le champion joué, +1 pour chaque autre membre de l'équipe (max 5). |
| Obéissance à 0 | Le champion désobéit : la partie est ignorée (ni victoire, ni mort). |
| Partie hors équipe | Partie de **repos** : elle ne compte pas, mais toute l'équipe regagne 1 d'obéissance. C'est ce qui évite le blocage quand votre seul champion tombe à 0. |
| Challenger | Palier sans fin, atteint après 36 victoires : on y cumule les victoires. Le run ne se termine que lorsque toute l'équipe est morte, ou en cas d'abandon. |
| Mode de jeu | Choisi à la création du run. **Normal** : Draft, Aveugle, Partie rapide. **Classé** : Solo/Duo et Flex. Les parties de l'autre mode sont ignorées. |
| Niveau | Chaque champion commence niveau 1 et gagne 1 niveau par victoire. |
| Herbe rappel | Obtenue en atteignant un niveau multiple de 5 (5, 10, 15…), si le champion n'en a pas déjà une (non cumulable). À sa prochaine défaite, il survit et l'herbe est consommée. Le rang ne progresse pas pour autant. |
| Négligence | 0 au départ. +1 pour chaque membre de l'équipe à chaque partie comptée jouée avec un autre champion, remise à 0 quand il joue. À 10, il est libéré et quitte l'équipe. |
| Note de partie | S+ à D, calculée sur 100 : KDA (30), participation aux kills (20), part des dégâts de l'équipe (20), CS/min (15), victoire (15). Riot ne fournit pas la note du client : c'est notre propre barème (`server/scoring.js`). |
| Note du run | Sur 100, provisoire en cours de run et finale à la fin : rang atteint (40, maximum à Challenger + 4 victoires), moyenne des parties (25), score de badges (20, maximum à 400 pts), taux de victoire (15). |
| Badges | 32 badges en 4 catégories (Combat, Séries, Pokédex, Progression), chacun obtenu une fois par run, de 5 à 80 points selon la difficulté. Liste et points dans `server/badges.js`. |
| Pokédex | Champions différents tués (lus dans la timeline de chaque partie comptée) et obtenus (starter et captures). Un Pokédex par run, plus un Pokédex global sur tous les runs. |
| Ignorées | Remakes (moins de 5 min), ARAM, Arena et autres modes. |

Tout se règle dans `server/rules.js` (`RULES` et `TIERS`) : paliers et nombre de divisions par palier (`divisions: null` = palier sans fin), fréquence des captures, files acceptées, taille d'équipe…

### Synchronisation

Le bouton « Synchroniser » (lancé aussi à l'ouverture du run) récupère les nouvelles parties dans l'ordre chronologique. Le traitement s'arrête sur chaque capture en attente, car l'équipe peut changer avant la partie suivante. Une fois la roulette résolue, il reprend tout seul.

## Structure

```
server/
  index.js       démarrage
  app.js         API Express : comptes, runs, synchronisation
  auth.js        mots de passe, sessions, invitations, codes de secours, liens de réinitialisation
  mail.js        envoi d'e-mails (SMTP)
  db.js          base libSQL (fichier local ou Turso)
  config.js      variables d'environnement
  api.test.js    tests de l'API (comptes, isolation)
  rules.js       moteur de règles (fonctions pures)
  badges.js      badges et points
  scoring.js     notes de partie et note de run
  leaderboard.js classements (top 10)
  rules.test.js  tests
  riot.js        client API Riot (limitation de débit, cache, normalisation)
  mock.js        fournisseur de parties simulées
  ddragon.js     liste des champions (Data Dragon)
client/src/
  pages/Home.jsx      nouveau run + historique
  pages/RunPage.jsx   carte, équipe, cimetière, Pokédex, badges, stats, journal
  pages/GlobalDex.jsx Pokédex global
  pages/AuthPage.jsx  connexion / création de compte
  pages/AccountPage.jsx  mot de passe, code de secours, suppression du compte
  pages/RulesPage.jsx    règles du jeu (page publique)
  pages/Leaderboard.jsx  classements (mes runs / tous les joueurs)
scripts/
  import-runs.js      importer d'anciens runs JSON dans un compte
  reset-password.js   réinitialiser un mot de passe
  secret.js           générer SESSION_SECRET
api/index.js          point d'entrée Vercel (serverless)
vercel.json           configuration Vercel
Dockerfile            image de production pour d'autres hébergeurs (Koyeb, Render, VPS…)
  components/         RunMap, Roulette, ChampionCard, StatsPanel, MatchLog…
```

Les données sont dans une base SQLite (libSQL) : fichier `data/nuzlocke.db` en local, Turso en ligne. Tables `users`, `runs` (le run complet en JSON, rattaché à son propriétaire) et `mock_matches` (parties simulées).

*Ce projet n'est pas affilié à Riot Games et n'est pas approuvé par Riot Games.*
