# Guide des configs (à lire en premier)

Ce guide répond à une seule question : **« je veux faire X, quel fichier je modifie, et que j'écris dedans ? »**
Le détail de chaque mécanisme (hash, Steam, Nexus…) est dans le [README du système d'instances](README.md).

## 1. Les 5 fichiers de config en un coup d'œil

Un jeu (une **instance**) est décrit par une clé commune, son `id` (ex : `Valheim-Valkream-v2`), répétée dans 3 couches.

| # | Fichier | Qui le modifie | Quand ça prend effet | Sert à |
| --- | --- | --- | --- | --- |
| 1 | `frontend/main/src/instances/instances.config.ts` | développeur | nouvelle version du **launcher** | **où** installer, **comment** lancer, serveur de jeu |
| 2 | `frontend/renderer/src/instances/instances.config.tsx` | développeur | nouvelle version du **launcher** | **look** : images, fonds, textes, réglages affichés |
| 3 | `backend/public/games/<id>/index.config.json` (ou `.yml`) | admin | immédiat (serveur) | **quels canaux** existent, plateformes, événement, mods affichés |
| 4 | `backend/public/games/<id>/latest.yml` (`latest.beta.yml`…) | admin | immédiat (serveur) | **quoi** installer et **quelle version** |
| 5 | `backend/public/games/<id>/config/*.json` | admin | immédiat (serveur) | événement, maintenance, liste des mods, contributeurs (affichage) |

Règle d'or : **le serveur ne décide jamais où le launcher écrit sur le disque.** Les chemins sont dans le fichier 1
(`entryPaths`) ; mettre `path` dans un `latest.yml` est refusé. `entryPaths` accepte un chemin ou un tableau de chemins :
une entrée est alors installée dans tous ces dossiers. Une entrée du `latest.yml` sans dossier dans `entryPaths` (pour
la plateforme), sans `type`, ou sans `content` (hors type `empty`) est **ignorée** : elle n'est ni installée ni signalée
comme erreur. Un serveur compromis ne peut donc pas écrire n'importe où.

```ts
entryPaths: {
  valheim: ["game/client", "game/server"],
}
```

Par défaut, le même contenu est extrait dans chaque dossier. Pour prendre un sous-dossier différent de la même archive
pour chaque destination, déclarez une liste `folder_in_zip` de même longueur, dans le même ordre.

```
joueur ouvre le launcher
   └─ fichier 1 (main)   : « Valheim-Valkream-v2 existe, son index est à /games/…/index.config.json »
        └─ fichier 3     : « canal stable = /games/…/latest.yml »
             └─ fichier 4 : « entrée `bepinex` version 5.4.2333, type zip_url, lien… »
                  └─ fichier 1 (entryPaths) : « `bepinex` s'installe dans game/ »
```

## 2. « Je veux… » → quel fichier

| Je veux… | Je modifie | Détail |
| --- | --- | --- |
| Publier une nouvelle version d'un mod ou d'une config | 4 (`latest.yml`) | changer `version` de l'entrée (et `content`/`hash` si besoin) |
| Mettre à jour le jeu lui-même | 4 → entrée de `game-base` | nouvelle `version` + nouveau lien/hash |
| Tester avant les joueurs | 4 (`latest.beta.yml`) | puis reporter dans `latest.yml` ; voir §5 |
| Ajouter un mod Thunderstore | 4 | ajouter `Auteur-Nom-Version` dans la liste de l'entrée Thunderstore |
| Ajouter une **nouvelle entrée** (nouveau dossier d'installation) | 1 (`entryPaths`) **et** 4 | l'entrée doit exister dans les deux, sinon elle est refusée |
| Changer l'emplacement d'une entrée | 1 (`entryPaths`) | le launcher réinstalle l'entrée au nouvel endroit |
| Afficher un événement / une maintenance | 5 (`event.json`, `maintenance.json`) | bandeau dans l'accueil ; une valeur par canal possible (§5) |
| Changer l'adresse du serveur de jeu (statut, joueurs) | 2 (`index.config`, clé `server`) | `{ "host": "play.example.com", "port": 2457, "timeout": 2000 }` : remplace l'adresse par défaut du launcher (champs facultatifs, déclinables par canal) ; le type de protocole reste celui du launcher |
| Changer la liste des mods affichée aux joueurs | 5 (`mods.json`) | l'onglet Tools génère ce fichier |
| Changer l'exécutable, les arguments de lancement, Java | 1 | `executable`, `command`, `launchArgs` |
| Ajouter un réglage joueur (case, liste, curseur) | 2 (`customGamesSettings`) | utilisable dans `launchArgs` via `{nom}` |
| Changer images, fond, musique, modèle 3D, textes | 2 | fichiers dans `frontend/renderer/src/assets/` (importés dans `instances.config.tsx`) |
| **Ajouter un jeu** | 1 + 2 + un dossier `backend/public/games/<id>/` | voir §6 |
| Désactiver un jeu sur une plateforme | 3 (`enabled`) | `win32` / `linux` / `darwin` |

## 3. Le `latest.yml` pas à pas

Un `latest.yml` est une **liste d'entrées**, rangées en deux niveaux. Chaque entrée = « un morceau à installer ».

```yaml
version: 2.34.37          # affichage seulement ; la mise à jour se décide entrée par entrée

game-base:                # niveau 1 : le jeu. En retard = réinstallation complète
  valheim:                # nom de l'entrée → doit exister dans entryPaths (fichier 1)
    version: 0.221.12     # change ⇒ le launcher remplace cette entrée
    type: zip_url         # comment on l'installe (voir §4)
    content: https://…/build-game-win32.zip

game-details:             # niveau 2 : mods, configs. Mise à jour incrémentale
  configs:
    version: 2.34.37
    type: zip_url
    folder_in_zip: config # on ne prend que ce dossier de l'archive
    content: https://thunderstore.io/package/download/ValheimValkream/Valkream/2.34.37/
    gameFolderToPreserve: [valheim_server.cfg]   # gardé tel quel chez le joueur
```

**Quand une entrée est-elle réinstallée ?** Quand sa `version` change, ou (pour `hash_url`) quand les fichiers du joueur ne
correspondent plus au `hash`. **Si tu changes `content` sans changer `version`, le launcher ne le voit pas** : incrémente toujours `version`.

**Options d'une entrée** (toutes optionnelles sauf `version` et `type`) :

| Option | Rôle | Exemple |
| --- | --- | --- |
| `type` | provider d'installation | `zip_url` |
| `content` | quoi télécharger : lien, liste ou manifeste | `https://…` |
| `hash` | sha256 du manifeste (types à hash) ou de l'archive `.zip` (`zip_url`) | manifeste : `yarn build:manifest` ; zip : `sha256sum fichier.zip` |
| `folder_in_zip` | sous-dossier de l'archive à extraire (sans `/` initial), ou une liste par destination | `config` ou `[client, server]` |
| `gameFolderToRemove` | supprimés avant la mise à jour | `[BepInEx/cache]` |
| `gameFolderToPreserve` | gardés à la mise à jour (config du joueur) | `[fichier.cfg]` ou `{ path, from: ">=1.2.0" }` |
| `to_ignore` | motifs ignorés par le hash et le nettoyage (logs, caches) | `[logs/**]` |
| `optional` | installée seulement si un réglage joueur est actif | `{ setting: boostFps }` |
| `key` | où lire la liste dans un fichier JSON lié | `dependencies.mods` |

Toute option (sauf `version`) peut être **déclinée par plateforme** :

```yaml
content:
  win32: https://…/build-win.zip
  linux: https://…/build-linux.zip
  default: https://…/build.zip      # utilisée si la plateforme n'est pas listée
```

Une entrée sans valeur pour la plateforme du joueur est simplement **ignorée** (pas d'erreur).

Pour `steam_library` et `depot_steam`, `buildid`, `steam-beta` et `depot` se déclinent aussi par plateforme (le depot Steam d'un jeu n'est pas
le même sous Windows et Linux). Sans `depot` pour la plateforme du joueur, la solution DepotDownloader n'est pas proposée :

```yaml
valheim:
  type: steam_library
  content: /games/Valheim-Valkream-v2/valheim-manifest.json
  buildid: { win32: 15245500, linux: 15245501 }   # valeurs d'exemple : à lire sur SteamDB
  depot:
    win32: { id: 892971, manifest: "5099988776655443322" }
    linux: { id: 896661, manifest: "1122334455667788990" }
```

### Notes de version (`changelog`, facultatif)

Rien dans le `latest.yml`. L'`index.config.json` déclare `changelog` comme `mods` ou `contributors` : un lien vers un fichier, ou les données en ligne, unique ou **par canal** (`{ "stable": "/games/x/changelog.json", "beta": "…" }`). Sans `changelog`, aucun onglet ni popup.

Le fichier `changelog.json` est un **index des versions** : pour chaque version `X.Y.Z`, soit le markdown directement, soit un lien vers un `.md`, soit `{ fr, en }` :

```json
{
  "1.2.0": "## Nouveautés\n- Nouveau pack de mods\n- Correction du **crash** au démarrage",
  "1.1.0": "/games/Valheim-Valkream-v2/changelog/1.1.0.md",
  "1.0.0": { "fr": "Première version", "en": "First release" }
}
```

- **Après une installation ou une mise à jour réussie** : si la version installée a des notes, un popup « Notes de version » s'ouvre (une fois par version) ; sinon rien.
- **Onglet Changelog** des réglages du jeu : toutes les versions (la plus récente ouverte), seulement si l'index n'est pas vide. Les onglets **Mods** et **Contributeurs** suivent la même règle : absents tant que le remote n'en publie pas.
- Markdown géré : titres `#`, listes `-` / `1.`, **gras**, _italique_, `code` (pas de HTML ni d'images).

**Une chaîne qui commence par `/` est un lien** vers un fichier du serveur (`/games/<id>/modpack.json`), pas un chemin disque :
`folder_in_zip` et `path` s'écrivent donc sans `/` au début.

## 4. Quel `type` choisir ?

| Je veux installer… | `type` | `content` | Bon à savoir |
| --- | --- | --- | --- |
| une archive (jeu, BepInEx, config) | `zip_url` | lien vers un `.zip` ou `.tar.gz` | le plus simple ; pas de vérification fichier par fichier. `hash` (facultatif) = sha256 du `.zip` : vérifié avant l'extraction, archive refusée si différent (sans effet sur un `.tar.gz`, extrait au fil du téléchargement) |
| un dossier de fichiers **vérifié par hash** | `hash_url` | lien vers `hash.json` | réparable, mises à jour fichier par fichier ; `hash` obligatoire |
| des mods Thunderstore | `thunderstore_modpack_url` | liste `[Auteur-Nom-Version, …]` | chaque mod a son dossier ; `api-url` pour Hexium |
| des mods Nexus Mods | `nexus_modpack_url` | liste `jeu-idMod-idFichier` | clé API du joueur ; Premium automatique ou clic manuel `nxm://` pour les comptes gratuits, `.zip` seulement |
| des fichiers / modpacks CurseForge | `curseforge_modpack_url` | ZIP exporté CurseForge, liste `projectId-fileId` ou JSON `files` | clé API personnelle configurée localement |
| rien (entrée réservée) | `empty` | aucun | ne télécharge ni ne supprime rien ; la version est simplement enregistrée |
| le jeu depuis la copie **Steam du joueur** | `steam_library` | manifeste de hash du jeu | rien n'est hébergé chez nous ; voir README « Jeux Steam » ; DepotDownloader en solution de secours |
| la version **exacte** du jeu, toujours téléchargée depuis Steam | `depot_steam` | manifeste de hash du jeu | comme `steam_library`, mais la bibliothèque Steam du joueur n'est jamais utilisée ; `depot` **obligatoire** (QR code) |

Arbre de décision rapide :

```
C'est le jeu commercial (Steam) ?            → steam_library (copie du joueur)
                                               ou depot_steam (toujours la version exacte, via DepotDownloader)
C'est un mod publié sur Thunderstore/Hexium ? → thunderstore_modpack_url
C'est un mod sur Nexus Mods ?                → nexus_modpack_url
Les fichiers doivent être réparables un par un ? → hash_url
Sinon                                        → zip_url
```

## 5. Les canaux : stable, beta, alpha, old

`index.config.json` (fichier 3) pointe un `latest*.yml` **par canal** :

```json
"channels": {
  "stable": "/games/Valheim-Valkream-v2/latest.yml",
  "beta":   "/games/Valheim-Valkream-v2/latest.beta.yml",
  "alpha":  "/games/Valheim-Valkream-v2/latest.alpha.yml",
  "old":    "/games/Valheim-Valkream-v2/latest.old.yml"
}
```

- Chaque canal a **sa propre installation** sur le disque : tester la beta ne touche jamais le jeu stable.
- `stable` est toujours proposé ; `beta` et `alpha` seulement si le joueur active « Afficher les canaux de test ».
- `old` (anciennes versions archivées) est présenté à part, sous les jeux actuels, et affiché par défaut ; le joueur peut le masquer (« Afficher les anciennes versions », onglet Launcher). Il ne dépend pas des canaux de test.
- Pour un jeu `launchOnly` sans `latest.yml`, `"old": true` à la racine de `index.config.json` le classe dans cette section ; `false` ou absent le laisse parmi les jeux actuels. Ce booléen ne remplace pas `channels.old`, qui reste le lien vers un `latest.old.yml` pour les jeux gérés par Valkream.
- Un canal absent d'`index.config.json` n'existe pas. Un jeu **sans `stable`** n'apparaît que si les tests sont activés.
- Workflow type : modifier `latest.beta.yml` → tester → copier dans `latest.yml`.

**Format des fichiers : YAML ou JSON, au choix.** Tous les fichiers de config (index, latest, listes de mods, événement,
maintenance, contributeurs…) peuvent être écrits en YAML ou en JSON : le launcher détecte le format par l'**extension** du lien
(`.yml` / `.yaml` → YAML, `.json` → JSON ; sans extension, JSON puis YAML). On peut donc mélanger : un `index.config.yml` qui
pointe vers un `event.json`. Le champ `indexUrl` de la config main désigne le bon fichier. Les manifestes de hash restent du JSON.

**Toute clé peut être déclinée par canal, puis plateforme, puis langue** (même quand cela n'a pas de sens, par exemple un BepInEx
différent selon la langue : le but est une base commune, la même règle partout) :

```yaml
event:                                   # par canal
  stable: /games/Valheim-Valkream-v2/config/event.json
  beta:   /games/Valheim-Valkream-v2/config/event.beta.json
requiredSpaceMb: { win32: 3000, linux: 2200 }          # par plateforme
description: { fr: "Bonjour", en: "Hello" }            # par langue
mods:                                                   # combinable, dans n'importe quel ordre
  default: /games/Valheim-Valkream-v2/config/mods.json
  beta:
    win32: { fr: /…/mods-beta-win-fr.json, en: /…/mods-beta-win-en.json }
```

- Une **table de variantes** est un objet dont **toutes** les clés sont du même type : `stable`/`beta`/`alpha` (canaux),
  `win32`/`linux`/`darwin` (plateformes) ou `fr`/`en` (langues), plus éventuellement `default`. Un objet qui a ses propres champs
  (`name`, `description`…) ou qui mélange les types reste une donnée.
- Valeur absente : canal → `default`, sinon `stable` ; plateforme → `default` ; langue → `default`, sinon `fr`, sinon `en`.
  Sans valeur applicable, la clé est ignorée (pour une entrée du latest : sans `type` ou `content`, l'entrée n'est pas proposée).
- Les tables s'imbriquent à toute profondeur. Les fichiers liés (liste de mods, événement…) peuvent eux aussi contenir des variantes.
- Exceptions : `channels` (lien du latest par canal) et `enabled` (activation par plateforme) de l'index sont déjà des tables du
  format et ne sont jamais traitées comme des variantes. Les **manifestes de hash** (chemin → hash) ne sont pas concernés.
- La langue suivie est celle du launcher ; un changement de langue s'applique sans retélécharger.
- À la validation (`validateRemoteIndex`), l'index est vérifié pour **chacune des 18 combinaisons** canal × plateforme × langue :
  une erreur propre à une variante l'indique (`index.event : lien invalide … [canal beta]`).
- L'accueil affiche l'événement et la maintenance **du canal sélectionné** ; les onglets Mods et Contributeurs, ceux du canal ouvert.
- **Maintenance planifiée** : `enabled` est l'interrupteur général. Avec un `start_date` (ISO 8601) dans le futur, la maintenance est *annoncée* (le lancement reste possible) ; sans `start_date` ou une fois passé, le lancement est *bloqué*. `end_date` est indicatif : la maintenance ne se termine que quand `enabled` passe à `false`.
- **Statut du serveur** : un clic ouvre un popup (joueurs en ligne si le protocole les expose via GameDig ; disponibilité sur 24 h, en mémoire). WindRose est interrogé avec le protocole Valve A2S de GameDig ; si le serveur ne répond pas à la requête de joueurs, le launcher teste son port TCP et affiche « En ligne », `?/?` joueurs et le ping de connexion. Le fallback TCP est également utilisé pour les autres jeux si GameDig échoue. Le bouton « Rejoindre » (`steam://connect/ip:port`) n'apparaît que si la config main de l'instance a `launchInServerDetails: true` (défaut : non).
- **Notifications** (fenêtre non focalisée) : serveur de nouveau disponible, maintenance commencée ou terminée.
- Schémas JSON : `doc/schemas/index.config.schema.json` et `doc/schemas/latest.schema.json` (autocomplétion VS Code, le second via l'extension YAML de Red Hat).
- Côté outils : `build-manifest --latest <fichier>` met à jour le `hash` d'un latest `.yml` (commentaires conservés) comme `.json`.

## 6. Ajouter un jeu en 3 étapes

1. **Main** (`instances.config.ts`) : `id`, `indexUrl`, `entryPaths` (où va chaque entrée), `executable` (ou
   `command` + `launchArgs`), `steamAppId` si c'est un jeu Steam. `server` (GameDig) est facultatif ; pour un jeu
   Steam-only, utiliser `launchOnly: true`, `steamAppId` et `entryPaths: {}` sans serveur.
2. **Render** (`instances.config.tsx`) : `name`, `images`, `background` (image, vidéo, audio, modèle 3D), `translations`,
   `customGamesSettings`. Déposer les fichiers dans `frontend/renderer/src/assets/` (importés dans `instances.config.tsx`).
3. **Remote** : créer `backend/public/games/<id>/` avec `index.config.json` et un `latest.yml` pour un jeu géré par
   Valkream. Pour `launchOnly`, l'index peut se limiter à `schemaVersion`, `id` et `enabled` (plateformes visibles),
   sans canal ni `latest.yml`. Lancer `yarn test` : `backend-files.test.ts` recoupe les couches et signale ce qui manque.

Exemples complets prêts à copier : [`examples/`](examples/README.md) (Valheim alpha via Steam, Minecraft avec Java installé par le launcher).

## WindRose : Steam et CurseForge

WindRose utilise l'AppID Steam **3041230** (jeu client), déjà déclaré dans `frontend/main/src/instances/instances.config.ts`. Le modèle non actif `backend/public/games/WindRose-Valkream-v1/latest/latest.example.yml` montre la structure `steam_library` et l'entrée CurseForge ; `curseforge-mods.example.json` illustre le format `files: [{ projectID, fileID }]`. Les IDs CurseForge de cet exemple sont fictifs : remplacez-les par les références réelles et utilisez une clé API CurseForge.

Le `latest.yml` publié reste volontairement en `empty` tant que les fichiers du jeu ne sont pas disponibles pour générer un manifeste exact. Depuis une installation Steam propre, créez le manifeste avec `yarn build:manifest <dossier-du-jeu> <sortie> --manifest-only --latest latest.yml --entry game-base.windrose`, récupérez le `buildid` correspondant à la version, puis remplacez les chemins et valeurs d'exemple. Ne publiez pas le modèle tel quel. L'AppID du serveur dédié est distinct et ne doit pas remplacer celui du jeu client.

## 7. Erreurs fréquentes

| Symptôme | Cause probable | Correction |
| --- | --- | --- |
| Entrée « non proposée » sur une plateforme | `content` ou `type` sans valeur pour cette plateforme et pas de `default` | ajouter la plateforme ou `default` |
| Entrée refusée : chemin inconnu | le nom d'entrée n'est pas dans `entryPaths` (fichier 1) | l'ajouter côté main (nouvelle version du launcher) |
| « `path` interdit » | `path:` écrit dans le `latest.yml` | le retirer : le chemin vient du main |
| Le joueur ne reçoit pas ma mise à jour | `content` changé mais `version` identique | incrémenter `version` |
| « hash invalide » / manifeste refusé | `hash` ne correspond plus à `hash.json` | relancer `yarn build:manifest … --latest latest.yml --entry <niveau>.<nom>` |
| « lien illisible » sur une option | URL ou `/chemin` inaccessible | vérifier le fichier sur le serveur ; l'entrée seule est invalidée, pas le launcher |
| « l'entrée `x` doit être installée avant » | `local:x/…` lu avant que `x` soit installée | déclarer `x` **avant** dans le `latest.yml` |
| Le jeu n'apparaît pas dans le choix | pas de canal visible (jeu sans `stable`, tests désactivés) ou `enabled` faux | voir §5 et `enabled` |
| Nexus : `err.nexusPremium` | compte gratuit sans lien de téléchargement direct | activez nxm:// dans les réglages puis cliquez sur « Manual Download » dans le navigateur |
| Steam : fichiers d'une autre version | le jeu du joueur n'est pas au build attendu | le dialogue propose 3 solutions (README « Jeux Steam ») |

## 8. Glossaire

- **Instance** : un jeu (ou une variante) identifié par son `id`.
- **Canal** : stable / beta / alpha ; chacun a son installation.
- **Entrée** : un bloc du `latest.yml` (ex : `bepinex`) = un morceau installé dans un dossier.
- **Provider** : le code qui sait installer un `type` d'entrée.
- **Manifeste / hash** : liste `{ fichier: sha256 }` d'un dossier et l'empreinte de cette liste ; sert à vérifier et réparer.
- **Remote** : le serveur de fichiers (`backend/`) ; **main** : le process Electron ; **render** : l'interface React.
