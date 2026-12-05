# Exemples d'instances

Ces fichiers ne sont pas branchés dans le launcher : ils servent de modèle (copier, adapter, publier). Les valeurs
qui ne peuvent pas être devinées (hash, build Steam, manifeste de dépôt) sont marquées « à renseigner ».

- `valheim-alpha-steam/` : canal **alpha** de `Valheim-Valkream-v2`, jeu copié depuis la bibliothèque Steam du joueur
  (`steam_library`, branche bêta Steam, DepotDownloader en option).
- `valheim-valkream-v2/` : copie commentée de l'instance **Valheim Valkream v2** en production (tables par plateforme, BepInEx, modpack
  Thunderstore, mods optionnels).
- `minecraft-java/` : instance Minecraft avec un **Java (JRE Temurin) installé par le launcher dans `/java`** et utilisé
  pour lancer le jeu (`command: "java/bin/javaw.exe"`), réglage de mémoire en curseur (`-Xmx{ram}M`).
- `tout-en-un/` : **toutes les fonctions du remote** dans une seule instance : canaux (dont `old`), événement, maintenance
  planifiée (`start_date` / `end_date`), serveur, contributeurs, mods, **changelog** (liens `.md` ou texte en ligne), `latest.yml`
  (jeu Steam, config en archive `.tar.gz`, modpack). Chaque fichier JSON déclare son `$schema` (autocomplétion VS Code).

Côté main (`instances.config.ts`), deux options utiles à ce jeu :

```ts
launchInServerDetails: true, // bouton « Rejoindre » (steam://connect) dans les détails du serveur
launchArgs: ["+connect", "{serverAddress}"], // {serverHost} {serverPort} {serverAddress} : connexion directe au lancement
```
