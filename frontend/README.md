# frontend : launcher Electron

```
main/                 process Electron (Node)
  app.ts              point d'entrée
  src/
    core/             services du launcher : constants, dirs, files, settings, launcher, server-infos
    lib/              helpers techniques sans logique métier (http/fetch, download-file, tar-extract, json-key, paths, patterns, version…)
    windows/          fenêtres (main, update) et preloads
    ipc/              handlers IPC : launcher-ipc, instance-ipc, admin-tools-ipc, sync-registry, check-for-updates
    instances/        les jeux : config main, remote/ (index, latest, liens), install/ (providers, hash, cache, flux tar.gz), local/ (rapport, statut, lancement), tools/ (outils admin)
renderer/             interface React + MUI
  src/instances/      config render de chaque jeu (images, fonds, textes, réglages)
  src/windows/        launcher (contexts, composants, panneaux, thèmes) et updater
shared/types/         types partagés main / preload / renderer (.d.ts uniquement)
scripts/              build-manifest (manifeste de hash d'un dossier), dev-main
```

## Commandes (depuis la racine du dépôt)

| Commande | Rôle |
| --- | --- |
| `yarn dev` / `yarn dev:fast` | launcher + backend en développement |
| `yarn test` | tests (`node:test` via `tsx`, à côté du code : `*.test.ts`) |
| `yarn typecheck` | types du main, du renderer, des tests et des scripts |
| `yarn workspace Valkream-Launcher build:manifest <source> <sortie>` | génère le manifeste de hash d'un dossier |
| `yarn workspace Valkream-Launcher hash:file <fichier>` | hash d'un zip (sha256) ou d'un manifeste `.json` ; `--latest … --entry …` l'écrit dans le latest.yml |
| `yarn workspace Valkream-Launcher check:assets` | vérifie les budgets PNG, vidéos, modèles GLB, textures et vertices |
| `yarn workspace Valkream-Launcher optimize:assets` | crée des copies optimisées dans `renderer/assets-optimized`, puis vérifie leurs budgets |
| `yarn build` | installeurs |

Dans VS Code, `Terminal > Exécuter la tâche...` propose les tâches `Assets : vérifier tailles et budgets` et `Assets : optimiser (copies)`. L'optimisation ne modifie jamais les sources : elle transcode les vidéos trop volumineuses, compresse/redimensionne les PNG dépassant leur budget et optimise les textures GLB en WebP. La géométrie est simplifiée seulement si elle dépasse 300 000 vertices; une compression avec pertes modérées peut modifier le rendu. Les copies restent dans `renderer/assets-optimized` pour vérification visuelle avant remplacement manuel des originaux. Le dossier est régénéré à chaque exécution de la tâche.

Prettier formate les fichiers compatibles à l'enregistrement, selon `.prettierrc.json`.

## Conventions

- Un seul pont IPC générique (`window.electron_API`) : les jeux sont désignés par leur `id` d'instance, jamais par une API par jeu.
- Types partagés dans `shared/types`, types internes à côté du code (`*.types.ts`).
- Réseau : un seul client, `fetch` natif (`lib/net/http.ts`) ; pas d'`axios`.
- Onglets admin d'un jeu (Dev, Tools, Debug) : voir `doc/instance-system/README.md`.
- En dev, React DevTools est détectée dans Chrome / Edge / Brave / Opera ou Firefox. Le `.xpi` Firefox est décompressé avant chargement ; certaines API Firefox peuvent rester incompatibles avec Electron. `REACT_DEVTOOLS_PATH` accepte un dossier décompressé (ou un `.xpi`).
- Téléchargements : limite de débit (réglage « Launcher ») et bouton Pause pendant une installation (`lib/net/transfer-control.ts`) ; la concurrence par serveur est adaptative (monte tant que le serveur suit, divisée par deux et pause `Retry-After` sur 429 / 503), voir `lib/net/adaptive-gate.ts`.
- Ajouter un jeu : voir `doc/instance-system/README.md`.
