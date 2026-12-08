# Ajouter une fonctionnalité (recettes)

Le code est organisé pour qu'une nouvelle fonction demande peu de fichiers et que les oublis soient attrapés par des tests. Ce guide donne les checklists ; chaque étape dit quel test protège l'oubli.

Commandes (depuis `frontend/`) : `yarn typecheck` (4 projets TypeScript), `yarn test`, `yarn lint` (à la racine). Les erreurs « Cannot find module 'yaml' / 'electron' » en local viennent d'un `yarn install` incomplet, la CI fait foi.

## 1. Ajouter un réglage (toggle ou liste)

1. **Type** : clé dans `shared/types/settings.d.ts` (`Settings`).
2. **Main** : valeur par défaut et validation dans `main/src/core/settings.ts` (`defaultSettings`, `isValidSetting`). Un effet de bord (ex : appliquer une limite) va dans `setSetting` et `init`.
3. **Export / import** : ajouter la clé dans `settings-transfer.test.ts` (l'objet `settings` du test est typé : TypeScript signale l'oubli).
4. **Interface** :
   - interrupteur : un composant d'une ligne basé sur `settings-list/setting-toggle.tsx` (voir `toggle-notifications.tsx`), qui prend `setting`, le préfixe i18n et des callbacks `onLoaded` / `onChanged` ;
   - liste : voir `select-download-limit.tsx` (`SelectSettings`).
5. **Textes** : `<préfixe>.label`, `.text`, `.on`, `.off` dans `fr.ts` **et** `en.ts` (`i18n.test.ts` vérifie mêmes clés et mêmes variables).
6. Monter le composant dans `InstanceSettings.tsx` (onglet Launcher).

## 2. Ajouter un canal IPC

1. **Contrat** : méthode dans `ElectronAPI` (`shared/types/ipc.d.ts`) avec ses types d'entrée / sortie.
2. **Preload** : `mainPreload.cts` (TypeScript refuse un preload qui n'implémente pas l'interface).
3. **Handler** : `ipcMain.handle("domaine:action", …)` dans `main/src/ipc/` ; valider les arguments (`unknown` puis garde de type), jamais de chemin du renderer pris tel quel.
4. `main/src/ipc/ipc-contract.test.ts` vérifie sans Electron que chaque `invoke` a son `handle`, chaque `send` son `on`, chaque poussée (`webContents.send`) son écouteur, et que toute la méthode déclarée est implémentée.

## 3. Textes et traductions

- **Renderer** : `renderer/src/i18n/fr.ts` et `en.ts`, `t("clé", { variable })`.
- **Main** (erreurs, progression, notifications) : `main/src/lib/errors/messages.ts` ; `new LocalizedError("err.xxx", { vars })`. Les variables restent des **valeurs brutes** : l'erreur est rendue dans les deux langues, donc la langue se change sans perdre le texte.
- **Tailles en octets** : ne jamais écrire « Mo » dans un message. Passer le nombre d'octets avec le filtre `{{espace|size}}` (`"{{free|size}} libres"`), le texte devient « 15,0 Go » ou « 15.0 GB » selon la langue.

## 4. Tailles, débits, durées

| Besoin | Fonction |
| --- | --- |
| Taille lisible, renderer | `formatBytes(octets)` dans `renderer/src/i18n/format-bytes.ts` |
| Débit, renderer | `formatBytesPerSecond(octets par seconde)` (même fichier) |
| Taille / débit, main | `formatBytes`, `formatBytesPerSecond` dans `main/src/lib/format/format-bytes.ts` (langue du joueur) |
| Cas purs / tests | `formatSize(octets, "fr" \| "en")`, `formatSpeed` (`format-size.ts`, `main/src/lib/format/` et copie dans `renderer/src/i18n/`) |

Règle d'affichage : unités o · Ko · Mo · Go · To (B · KB · MB · GB · TB en anglais), base 1024, décimales selon la taille (1,23 · 12,3 · 123), virgule ou point selon la langue. Les deux copies de `format-size.ts` sont comparées par `scripts/format-size-parity.test.ts` : modifier l'une impose de modifier l'autre.

## 5. Réseau : téléchargements et API

- **Fichier** : `downloadFile` (`main/src/lib/net/download-file.ts`) gère reprise, coupures, 429 / 503, inactivité. Ne pas réécrire de téléchargement à la main.
- **Concurrence par serveur** : `gateFor(url)` (`adaptive-gate.ts`) monte tant que le serveur suit et recule sur 429. `downloadFile` l'utilise déjà.
- **Limite de débit et pause** : `transfers` (`transfer-control.ts`) ; un flux appelle `transfers.waitForTurn(octets, signal)` avant d'écrire chaque morceau.
- **API tierce** (Thunderstore, Nexus…) : `mapLimited` (`limiter.ts`) : appels simultanés limités, espacement, reprise sur 429.
- **Journal sans spam** : `errorOnce` (`log-throttle.ts`) pour une erreur qui se répète (sondage toutes les 5 s).

## 6. Fichiers et installation

- Toute écriture dans l'installation passe par la préparation puis la bascule (`staging.ts`, journal de bascule) : une coupure ne laisse jamais un jeu à moitié mis à jour.
- Espace disque : `assertDiskSpace` (`disk-space.ts`) avant téléchargement et avant extraction ; `asDiskFullError` pour ENOSPC.
- Nouveau type d'entrée : un provider (`install/providers/`), son enregistrement et `ENTRY_TYPES` dans `validate-entry.ts` ; `schema.test.ts` vérifie que le schéma JSON de `latest.yml` suit.

## 7. Nouveau fichier de config distant

1. Type + validation (`instances/remote/validate*.ts`).
2. Schéma JSON dans `doc/schemas/` et son entrée dans `.vscode/settings.json` (autocomplétion) ; `schema.test.ts` fait échouer l'oubli.
3. Un exemple dans `doc/instance-system/examples/` : `examples.test.ts` le valide contre le vrai code. Dans un `latest.yml` d'exemple, un hash doit contenir au moins une lettre (YAML lit « 0000… » comme un nombre).

## 8. Conventions

- En-tête `@author Valkream Team` / `@license MIT-NC` ; commentaires et textes admin en français ; MUI pour l'interface.
- Dans les tests, importer avec l'extension `.js` côté main.
- Pas de dépendance ajoutée sans nécessité : le main est compilé tel quel, le renderer est packé par Vite.
