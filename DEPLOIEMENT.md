# Mettre le site en ligne gratuitement, sans carte bancaire

| Rôle | Service | Offre gratuite |
|---|---|---|
| Code | **GitHub** (dépôt privé) | Chaque `git push` redéploie le site. |
| Site + API | **Vercel** (offre Hobby) | Sans carte bancaire. Adresse `https://….vercel.app`, HTTPS inclus. |
| Base de données | **Turso** (offre Free) | SQLite en ligne, 5 Go, toujours allumée. |
| E-mails (optionnel) | **Brevo** (offre Free) | 300 e-mails/jour, sans carte bancaire. Sert aux liens « mot de passe oublié ». |

**Veille et réveil** : sur Vercel, le serveur ne tourne que lorsqu'il reçoit des requêtes. Après une période sans visite, la première requête prend une à deux secondes de plus le temps qu'il redémarre. Rien n'est perdu : tout est dans Turso.

L'offre Hobby de Vercel est réservée aux projets personnels non commerciaux, ce qui correspond à un site entre amis.

---

## 1. Préparer les secrets (2 min)

Dans le dossier du projet :

```bash
npm install
npm run secret        # affiche une longue valeur aléatoire → SESSION_SECRET
```

Choisissez aussi un **code d'invitation** de départ (6 caractères minimum, ex. `faille-2026`). Il est **obligatoire** pour créer un compte. Vous pourrez le changer plus tard depuis le site.

## 2. Créer la base Turso (5 min)

1. Créez un compte sur **https://turso.tech** (connexion GitHub possible, sans carte).
2. Créez une base, par exemple `nuzlocke`, dans une région européenne.
3. Notez :
   - l'**URL** de la base : `libsql://nuzlocke-votrecompte.turso.io` ;
   - un **token** d'accès (bouton « Create token » / « Generate token » sur la page de la base).

Les tables sont créées automatiquement au premier démarrage.

## 3. (Optionnel) Configurer les e-mails avec Brevo (10 min)

Sans cette étape, le site fonctionne : en cas d'oubli, chaque joueur utilise son **code de secours**, donné à l'inscription. Avec cette étape, il peut aussi recevoir un **lien par e-mail**.

1. Créez un compte gratuit sur **https://www.brevo.com**.
2. Ajoutez et vérifiez une **adresse d'expédition** (menu *Expéditeurs, domaines et IP dédiées*) : Brevo vous envoie un e-mail de confirmation.
3. Dans *SMTP & API* → onglet **SMTP**, notez le **serveur** (`smtp-relay.brevo.com`), le **port** (`587`), l'**identifiant** et créez une **clé SMTP** (c'est le mot de passe).

> Les e-mails envoyés depuis une adresse Gmail/Outlook via un service tiers arrivent parfois dans les indésirables. Le message affiché sur le site rappelle de vérifier ce dossier.

## 4. Mettre le code sur GitHub (5 min)

1. Créez un dépôt **privé** sur https://github.com/new (ex. `lol-nuzlocke`), sans README.
2. Dans le dossier du projet :

```bash
git init
git add .
git status            # vérifiez que .env et data/ n'apparaissent PAS
git commit -m "Nuzlocke de la Faille"
git branch -M main
git remote add origin https://github.com/VOTRE-PSEUDO/lol-nuzlocke.git
git push -u origin main
```

Le `.gitignore` exclut déjà `.env`, `data/` et `node_modules` : votre clé Riot ne part jamais sur GitHub.

## 5. Déployer sur Vercel (10 min)

1. Créez un compte sur **https://vercel.com** avec **Continue with GitHub** (offre Hobby, aucune carte demandée).
2. **Add New… → Project** → importez le dépôt `lol-nuzlocke`.
3. **Framework Preset** : laissez **Other** (le fichier `vercel.json` du projet règle déjà la compilation, le dossier `dist` et les routes).
4. Ouvrez **Environment Variables** et ajoutez :

| Variable | Valeur | Obligatoire |
|---|---|---|
| `RIOT_API_KEY` | votre clé personnelle Riot (`RGAPI-…`) | oui |
| `DATABASE_URL` | l'URL Turso (`libsql://…`) | oui |
| `DATABASE_AUTH_TOKEN` | le token Turso | oui |
| `SESSION_SECRET` | la valeur de `npm run secret` | oui |
| `INVITE_CODE` | votre code d'invitation de départ | oui |
| `ADMIN_EMAILS` | votre adresse e-mail | oui |
| `SMTP_HOST` | `smtp-relay.brevo.com` | pour les e-mails |
| `SMTP_PORT` | `587` | pour les e-mails |
| `SMTP_USER` | l'identifiant SMTP Brevo | pour les e-mails |
| `SMTP_PASS` | la clé SMTP Brevo | pour les e-mails |
| `MAIL_FROM` | `Nuzlocke <adresse-vérifiée@exemple.fr>` | pour les e-mails |

5. **Deploy**. Au bout d'une minute ou deux, le site est en ligne à l'adresse affichée (`https://lol-nuzlocke-xxxx.vercel.app`). Vous pouvez la raccourcir dans *Settings → Domains* (ex. `nuzlocke-faille.vercel.app`, gratuit).

Chaque `git push` sur `main` redéploie automatiquement. Après avoir modifié une variable d'environnement, relancez un déploiement (*Deployments → … → Redeploy*).

## 6. Créer votre compte et récupérer vos runs

1. Ouvrez le site → **Créer un compte** avec l'adresse mise dans `ADMIN_EMAILS` et le code d'invitation.
2. **Notez votre code de secours** (bouton Copier ou Télécharger).
3. Sur votre ordinateur, importez vos runs locaux dans la base en ligne :

```bash
DATABASE_URL="libsql://nuzlocke-votrecompte.turso.io" \
DATABASE_AUTH_TOKEN="votre-token-turso" \
npm run import-runs -- vous@exemple.fr data/runs
```

4. Dans **Mon compte → Code d'invitation**, copiez le **lien d'invitation** (le code y est pré-rempli) et envoyez-le à vos amis.

## Autonomie des joueurs

Chaque joueur gère seul son compte, sans passer par vous :

- **Mot de passe oublié ?** sur l'écran de connexion :
  - **Lien par e-mail** (si Brevo est configuré) : valable 1 heure, utilisable une seule fois ;
  - **Code de secours** : l'adresse e-mail + le code reçu à l'inscription. Un nouveau code est donné après chaque usage.
- **Mon compte** : changer de mot de passe, générer un nouveau code de secours, supprimer son compte.

Dépannage de dernier recours (un joueur sans e-mail configuré qui a perdu son code) : `npm run reset-password -- ami@exemple.fr NouveauMotDePasse`, avec `DATABASE_URL` et `DATABASE_AUTH_TOKEN` comme ci-dessus.

## Gestion courante

- **Changer le code d'invitation** : *Mon compte → Code d'invitation* (visible pour les adresses de `ADMIN_EMAILS`). L'ancien code ne permet plus de s'inscrire ; les comptes existants ne sont pas touchés. `INVITE_CODE` ne sert qu'au tout premier démarrage.
- **Changer la clé Riot** : modifiez `RIOT_API_KEY` sur Vercel puis redéployez.
- **Quota Riot** : la clé est partagée par tous (100 requêtes / 2 min, 2 requêtes par partie). Les parties sont traitées par lots de 8 et chaque run ne peut être resynchronisé qu'après 20 secondes.
- **Sauvegarde** : `turso db shell nuzlocke .dump > sauvegarde.sql` (outil en ligne de commande Turso).

## Autres hébergeurs

Le `Dockerfile` permet aussi d'héberger le site sur un service qui fait tourner des conteneurs (Koyeb, Render, un VPS…). Variables identiques, `NODE_ENV=production` et `PORT=8000` déjà définis dans l'image.
