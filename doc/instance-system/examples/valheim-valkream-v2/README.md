# Exemple : Valheim Valkream v2 (réel)

Copie de `backend/public/games/Valheim-Valkream-v2` : l'instance Steam + BepInEx + modpack Thunderstore en production.
`latest.yml` est vérifié par les tests (`examples.test.ts`) avec les `entryPaths` du main.

## Structure

| Fichier serveur | Rôle |
| --- | --- |
| `index.config.json` | `id`, espace requis, plateformes (`enabled`), canal `stable` → `latest/latest.yml`, événement, maintenance, contributeurs, mods |
| `latest/latest.yml` | les entrées à installer (`game-base` : jeu + BepInEx, `game-details` : configs + mods) |
| `latest/hash/valheim-<version>-<plateforme>.hash.json` | manifeste `{ chemin: sha256 }` du jeu, un par plateforme |
| `latest/config/*.json` | événement, maintenance, contributeurs, liste des mods |

## Ce qui est propre à ce jeu

- `valheim` : `type: steam_library`, `content` / `hash` / `depot` sont des **tables par plateforme** (`win32`, `linux`, `darwin`),
  `buildid` est le build Steam (peut aussi être une table par plateforme). `to_ignore` exclut `BepInEx/**` du hash du jeu.
- `bepinex` : `zip_url` depuis Thunderstore, `folder_in_zip` pour ne garder que le contenu du dossier.
- `mods-thunderstore` : `thunderstore_modpack_url`, `key: dependencies` ; les `mods-*` optionnels ne s'installent que si le
  réglage (`optional.setting`) est actif.
- Dossiers d'installation (config main, jamais dans le latest) : `valheim`, `bepinex` → `game` ; `mods-*` → `game/BepInEx/plugins` ;
  `configs` → `game/BepInEx/config`.

## Publier une nouvelle version

Onglet Tools → assistant de mise à jour : charger le jeu, modifier les entrées (nouvelle version Steam, mods, notes), puis
enregistrer les fichiers modifiés dans l'arborescence du serveur (`games/Valheim-Valkream-v2/…`). Les archives créées par
l'assistant sont en `.tar.gz` par défaut (extraites pendant le téléchargement), `.zip` au choix.
