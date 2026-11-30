# TODO

Seules les tâches **ouvertes et réalisables en code** sont listées (tout ce qui est fait est retiré ; ce qui demande une machine Windows, Electron lancé, un build réel ou des données Steam / réseau est à suivre à part). Légende : (+) petit · (++) moyen · (+++) gros.

## Moteur d'installation et publication

- [ ] (+) Versionner les anciens `latest.yml` (rollback d'une version).
- [ ] (++) Backend : en-têtes de cache (ETag, `Cache-Control`) pour les gros fichiers, puis Dockerfile.

## Launcher / interface

- [ ] (+) Onglet Tools : champ « source Thunderstore » (`Auteur/Nom/Version` → dépendances) et écriture du hash dans le `latest.yml`.
- [ ] (++) Page Mods : recherche, filtres par catégorie, version installée vs disponible (admin seulement).
- [ ] (+) Plusieurs instances du même jeu : choix, duplication, suppression avec taille occupée.
- [ ] (++) Accessibilité : contraste des thèmes et audit clavier complet.
- [ ] (+) Typer les canaux IPC de bout en bout (`shared/types/ipc.d.ts`).

## Fiabilité des installations

- [ ] (+) Vérification d'intégrité en arrière-plan après une mise à jour du jeu (hash des fichiers critiques) avec notification discrète.
- [ ] (+) Reprise après coupure de la bascule atomique : écrire un petit journal « bascule en cours » pour que « Vérifier » sache quoi terminer.
- [ ] (++) Test d'installation complète sur un faux serveur local (backend de dev + faux zips) dans la CI : installation, mise à jour, annulation, reprise.

## Documentation

- [ ] (+) Schéma JSON du `latest.yml` (autocomplétion VS Code, comme pour `index.config.json`).
- [ ] (+) Page « Dépannage joueur » (jeu qui ne se lance pas, Steam introuvable, dossier non vide, pare-feu) liée depuis le launcher.

## Idées de fonctionnalités

### Pour les joueurs

- [ ] (++) Profils de mods : activer / désactiver des groupes (ex : « boost FPS », « graphismes ») avec aperçu de l'espace et du gain, sans réinstaller (base : entrées `optional`).
- [ ] (++) Sauvegarde et restauration des mondes / configs avant chaque mise à jour du jeu (zip daté, 3 dernières conservées).
- [ ] (+) Restauration de la version précédente d'une entrée après une mise à jour qui pose problème (rollback local).
- [ ] (+) Statut du serveur enrichi : liste des joueurs en ligne dans un popup, historique de disponibilité, bouton « Rejoindre » (`steam://connect/ip:port`) seulement si le jeu n'a pas de commande de lancement.
- [ ] (+) Prévenir quand le serveur redevient disponible ou quand une maintenance se termine (système de notifications).
- [ ] (++) Limite de bande passante et pause / reprise manuelle des téléchargements.
- [ ] (+) Lancer le jeu directement connecté au serveur (argument de connexion déclaré dans `launchArgs`).
- [ ] (?) Nouveau type de jeu « launch only » : rien n'est téléchargé en local, juste le lien avec la palette de jeux Valkream (pas de paramètres spécifiques).

### Pour les admins

- [ ] (++) Onglet « Publier » : assistant qui calcule le hash, met à jour `latest.beta.yml`, incrémente la version et vérifie les liens avant publication.
- [ ] (+) Planification d'une maintenance : message affiché à l'avance et blocage du lancement pendant la fenêtre.
