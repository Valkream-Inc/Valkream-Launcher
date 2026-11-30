/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Tools (admin) : outils de préparation du remote, présentés en étapes simples
 * (1. source, 2. lancer avec une barre de progression, 3. résultat). Un fichier par outil dans `tools/` :
 * - hash d'un dossier : `hash` du latest.yml + `hash.json`, export prêt pour le backend ;
 * - hash d'un fichier : manifeste (hash du launcher) ou archive (sha256) ;
 * - version Steam : un manifeste téléchargé avec DepotDownloader, hashé, prêt pour le latest.yml ;
 * - liste de mods : depuis un manifest Thunderstore, avec images, descriptions et liens.
 */

import DepotVersionsTool from "./tools/DepotVersionsTool";
import HashFileTool from "./tools/HashFileTool";
import HashFolderTool from "./tools/HashFolderTool";
import CompareReleasesTool from "./tools/CompareReleasesTool";
import SettingsTransferTool from "./tools/SettingsTransferTool";
import ModsListTool from "./tools/ModsListTool";

export default function InstanceToolsTab() {
  return (
    <>
      <HashFolderTool />
      <HashFileTool />
      <DepotVersionsTool />
      <CompareReleasesTool />
      <ModsListTool />
      <SettingsTransferTool />
    </>
  );
}
