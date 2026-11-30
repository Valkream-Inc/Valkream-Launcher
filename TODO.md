# TODO

Seules les tâches **ouvertes** sont listées. Légende : (+) petit · (++) moyen · (+++) gros.

## Avant une beta publique (bloquant)

- [ ] Lancer le **build à blanc** (Actions → *Launcher Build* → *Run workflow*), télécharger l'artefact `launcher-dry-run` et tester les installeurs sur Windows (la version est désormais `3.0.0-beta.1`, SemVer valide).
- [ ] Vérifier le workflow *Launcher Build* sur `main` après correction (corepack) : première exécution complète jamais observée (NSIS, `check:build`, `check:runtime`, assets de release).
- [ ] Faire un parcours complet sur une machine Windows propre : installation du launcher, mise à jour depuis la version précédente, installation d'un jeu, désinstallation.
- [ ] Lancer `check:build` / `check:runtime` en CI sur les pull requests (le lint est désormais bloquant).

## À faire avant la prochaine release

- [ ] Migrer vers `steam_library` : Valheim alpha est fait (`hash/alpha-game.json`, `depot` renseigné) ; reste Valheim stable / beta et 7 Days to Die (manifeste depuis une installation Steam propre : `yarn build:manifest … --manifest-only`), puis retirer les zips hébergés.
- [ ] Valider dans Electron : zoom, barre d'outils, défilement, pastilles de portée, canaux, déplacement du dossier des jeux (dont entre deux disques), pagination, fond 3D chargé à la demande, installeur NSIS (jamais compilé ici).
- [ ] Lancer `yarn build` complet : `check:build` et `check:runtime` (démarrage Electron) n'ont jamais tourné sur un vrai build.

## Moteur d'installation et publication

- [ ] (+++) Mise à jour différentielle des gros fichiers (bsdiff / zstd).
- [ ] (++) `build-manifest --zip` / `--tar.gz` : générer aussi l'archive d'une entrée `hash_url`.
- [ ] (+) Signature des manifestes (ou des `latest.yml`) pour ne pas dépendre uniquement de HTTPS.
- [ ] (+) Versionner les anciens `latest.yml` (rollback d'une version).
- [ ] (++) Dockerfile du backend + en-têtes de cache (ETag, `Cache-Control`) pour les gros fichiers.

## Launcher / interface

- [x] Aperçu de la commande effective (onglet Debug : commande, arguments, dossier de travail ; même plan que « Jouer »).
- [ ] (+) Onglet Tools : champ « source Thunderstore » (`Auteur/Nom/Version` → dépendances) et écriture du hash dans le `latest.yml`.
- [ ] (++) Page Mods : recherche, filtres par catégorie, version installée vs disponible --> admin only.
- [ ] (+) Plusieurs instances du même jeu : choix, duplication, suppression avec taille occupée.
- [ ] (++) Accessibilité : `prefers-reduced-motion` et focus clavier visible faits (CSS global) ; reste le contraste des thèmes et l'audit clavier complet.
- [x] Mode hors ligne explicite : bandeau « dernières informations connues » dans le choix du jeu quand seul le cache répond.
- [ ] (++) Migrer les CSS des thèmes vers MUI (modern → old → futuristic), avec contrôle visuel (base : `windows/launcher/theme/mui-themes.ts`).
- [x] Chemin d'installation demandé au premier démarrage : à valider dans Electron (panneau, choix d'un autre disque, rechargement).

## Code, tests, sécurité

- [ ] (++) Tests du renderer (contexts, `InstanceSettings`, `InstanceButton`) avec Testing Library.
- [ ] (++) Tests de bout en bout (Playwright + Electron) sur le backend de dev : installation, mise à jour, réparation.
- [ ] (+) Typer les canaux IPC de bout en bout (`shared/types/ipc.d.ts`).
- [ ] (+) Fenêtres Electron : activer `sandbox` et une CSP plus stricte.
- [x] (+) `yarn npm audit` (dépendances de production, sévérité haute) en CI, non bloquant : à rendre bloquant si le bruit reste faible.

## Propositions (à trier)

### Fiabilité des installations

- [x] Bouton « Réparer » proposé automatiquement dans l'onglet Jeu quand le rapport détecte un fichier modifié ou manquant (hook `use-repair`, partagé avec l'onglet Debug).
- [ ] (+) Vérification d'intégrité en arrière-plan après une mise à jour du jeu (hash des fichiers critiques) avec notification discrète.
- [ ] (+) Reprise après coupure de la bascule atomique : écrire un petit journal « bascule en cours » pour que « Vérifier » sache quoi terminer.
- [ ] (++) Test d'installation complète sur un faux serveur local (backend de dev + faux zips) dans la CI : installation, mise à jour, annulation, reprise.

### Performance

- [x] Vidéos des jeux réencodées en 720p30 H.264 (CRF 26, fenêtre 1280×720) : 91+95+8 Mo → 17+28+2 Mo (`ffmpeg -i in.mp4 -vf scale=-2:720,fps=30 -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 96k out.mp4`).
- [x] Modèles 3D recompressés (gltf-transform : meshopt + textures WebP 1024) : `SevenDtoD-3d.glb` 95 → 1,5 Mo, `Valheim-3d.glb` 3,8 → 0,6 Mo.
- [x] Fond vidéo : image du jeu en poster, métadonnées seules préchargées, vidéo en pause quand la fenêtre est masquée ou réduite ; compteur FPS léger (Ctrl + Maj + clic) à la place du graphique.
- [ ] (+) Mesurer le temps de démarrage (fenêtre visible, premier panneau) et le garder sous un budget vérifié dans la CI.
- [ ] (+) Analyseur de bundle Vite (`rollup-plugin-visualizer`) pour repérer les modules lourds du renderer (MUI icons importés un par un).

### Build et release

- [ ] (+) CI : lancer `yarn check:build` et `yarn check:runtime` sur chaque PR (aujourd'hui seulement dans le workflow de build).
- [ ] (++) Signature de code Windows de l'installeur (SmartScreen) et publication automatique des notes de version.
- [ ] (+) `yarn knip` (ou équivalent) en CI : détecte fichiers, exports et dépendances inutilisés avant qu'ils s'accumulent.

### Documentation

- [x] Schéma JSON de `index.config.json` (`doc/schemas`, branché dans VS Code, test d'alignement) ; reste celui du `latest.yml`.
- [x] `yarn new:game <id>` : crée index.config.json + latest.yml valides (jamais d'écrasement), testé avec les validateurs.
- [ ] (+) Page « Dépannage joueur » (jeu qui ne se lance pas, Steam introuvable, dossier non vide, pare-feu) liée depuis le launcher.

### Interface et accessibilité

- [x] Export / import des réglages du launcher (onglet Tools, dev ; sans la clé API Nexus ; clés inconnues ou invalides ignorées).
- [x] Raccourcis clavier : Échap = retour (réglages → accueil → choix du jeu), Entrée = Jouer (quand le bouton propose de jouer), focus clavier visible.
- [x] Notifications de fin d'installation / d'action requise / d'erreur quand le launcher est en arrière-plan (déjà en place : `notify.*`).

## Idées de fonctionnalités

### Pour les joueurs

- [ ] (++) Profils de mods : activer / désactiver des groupes (ex : « boost FPS », « graphismes ») avec aperçu de l'espace et du gain, sans réinstaller (base : entrées `optional`).
- [ ] (++) Sauvegarde et restauration des mondes / configs avant chaque mise à jour du jeu (zip daté, 3 dernières conservées).
- [ ] (+) Restauration de la version précédente d'une entrée après une mise à jour qui pose problème (rollback local).
- [x] Journal des changements : `changelog` en haut du `latest.yml` (markdown, lien .md ou `{ fr, en }`), popup une fois par version après installation / mise à jour, bouton « Notes de version » dans l'onglet Jeu (doc : configs.md).
- [ ] (+) Statut du serveur enrichi : liste des joueurs en ligne dans un popup, historique de disponibilité, bouton « Rejoindre » (`steam://connect/ip:port`) --> que si pas de commande launch.
- [ ] (+) Prévenir quand le serveur redevient disponible ou quand une maintenance se termine. system de notifications
- [ ] (++) Limite de bande passante et pause / reprise manuelle des téléchargements.
- [ ] (+) Lancer le jeu directement connecté au serveur (argument de connexion déclaré dans `launchArgs`).
- [ ] (?) crée un nouveau type jeu launch only qui ne télécharge rien en local donc pas de param spécifique juste pour faire le lien avec la pallete de jeux Valkream

### Pour les admins

- [ ] (++) Onglet « Publier » : assistant qui calcule le hash, met à jour `latest.beta.yml`, incrémente la version et vérifie les liens avant publication.
- [ ] (+) Comparaison de deux `latest.yml` (alpha vs beta vs stable) : entrées ajoutées, retirées, versions différentes.
- [ ] (+) Planification d'une maintenance : message affiché à l'avance et blocage du lancement pendant la fenêtre.
- [ ] (+) Vérification automatique des liens du `latest.yml` (HTTP 200, taille, hash) en CI, avec alerte si un lien Thunderstore / Nexus disparaît.

### Écosystème

- [ ] (++) Import d'un modpack Thunderstore complet (profil `r2modman`/`gale`) comme entrée du `latest.yml`.
- [ ] (++) Support de Linux / macOS dans le test de démarrage et les installeurs (AppImage, dmg), avec les chemins par plateforme déjà prévus dans les configs.

### Poids de l'installeur (le plus gros gain restant)

- [ ] (++) Modèle 3D `SevenDtoD-3d.glb` : **97 Mo** (Valheim : 4 Mo). Compresser avec `gltf-transform` (meshopt + textures WebP/KTX2) ; objectif < 10 Mo.
- [ ] (++) Bandes-annonces `*-trailer.mp4` : **~92 Mo chacune** (1080p, 7,5 Mb/s). Ré-encoder en 720p, CRF 28 (~10-15 Mo) ou héberger sur le serveur et les charger à la demande ; `pre-loading.mp4` (8 Mo) aussi.
- [ ] (+) Audios `*-song.mp3` (2 Mo et 1,4 Mo) : passer en 96 kbit/s ou hors installeur.

- [x] Outil dev « Comparer deux latest.yml » (onglet Tools) : entrées ajoutées, retirées, champs modifiés.
