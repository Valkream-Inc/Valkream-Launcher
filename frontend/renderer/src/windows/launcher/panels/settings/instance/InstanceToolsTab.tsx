/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Tools (admin) : outils de préparation du remote, rangés par catégorie (un onglet chacune)
 * et présentés en étapes simples (1. source, 2. lancer avec une barre de progression, 3. résultat).
 * Un fichier par outil dans `tools/` :
 * - Publier : assistant (hash, version, vérification des liens, enregistrement) ;
 * - Hash : dossier (`hash` du latest.yml + `hash.json`, export backend), fichier (manifeste ou archive) ;
 * - Publication : version Steam (DepotDownloader), incrémenter, comparer deux latest.yml ;
 * - Mods : liste Thunderstore (images, descriptions, liens), mises à jour d'un modpack ;
 * - Launcher : export / import des réglages.
 */

import { Box, Tab, Tabs } from "@mui/material";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import BumpLatestTool from "./tools/BumpLatestTool";
import CompareReleasesTool from "./tools/CompareReleasesTool";
import DepotVersionsTool from "./tools/DepotVersionsTool";
import HashFileTool from "./tools/HashFileTool";
import HashFolderTool from "./tools/HashFolderTool";
import ModsListTool from "./tools/ModsListTool";
import ModUpdatesTool from "./tools/ModUpdatesTool";
import PublishTool from "./tools/PublishTool";
import SettingsTransferTool from "./tools/SettingsTransferTool";

const CATEGORIES: { id: string; content: ReactNode }[] = [
  { id: "publish", content: <PublishTool /> },
  {
    id: "hash",
    content: (
      <>
        <HashFolderTool />
        <HashFileTool />
      </>
    ),
  },
  {
    id: "release",
    content: (
      <>
        <BumpLatestTool />
        <DepotVersionsTool />
        <CompareReleasesTool />
      </>
    ),
  },
  {
    id: "mods",
    content: (
      <>
        <ModsListTool />
        <ModUpdatesTool />
      </>
    ),
  },
  { id: "launcher", content: <SettingsTransferTool /> },
];

export default function InstanceToolsTab() {
  const { t } = useTranslation();
  const [category, setCategory] = useState(CATEGORIES[0].id);
  return (
    <>
      <Tabs
        value={category}
        onChange={(_event, next: string) => setCategory(next)}
        variant="scrollable"
        scrollButtons="auto"
        aria-label={t("tools.categories.label")}
        sx={{ mb: 1 }}
      >
        {CATEGORIES.map(({ id }) => (
          <Tab key={id} value={id} label={t(`tools.categories.${id}`)} />
        ))}
      </Tabs>
      {/* Toutes les catégories restent montées (juste masquées) : changer d'onglet ne coupe ni un outil en cours
          (hash, téléchargement Steam…) ni ses résultats, et ne perd pas ce qui était saisi. */}
      {CATEGORIES.map(({ id, content }) => (
        <Box key={id} role="tabpanel" hidden={id !== category} sx={{ display: id === category ? "block" : "none" }}>
          {content}
        </Box>
      ))}
    </>
  );
}
