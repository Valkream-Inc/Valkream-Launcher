/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Tools (admin) : outils de préparation du remote, rangés par catégorie (un onglet chacune)
 * et présentés en étapes simples (1. source, 2. lancer avec une barre de progression, 3. résultat).
 * L'assistant de mise à jour (`tools/update/`) est mis en avant ; les petits outils restent accessibles derrière
 * « Afficher les petits outils » :
 * - Hash : dossier (`hash` du latest.yml + `hash.json`, export backend), fichier (manifeste ou archive) ;
 * - Publication : version Steam (DepotDownloader), comparer deux latest.yml ;
 * - Mods : liste Thunderstore (images, descriptions, liens), mises à jour d'un modpack ;
 * - Launcher : export / import des réglages.
 */

import { Box, FormControlLabel, Switch, Tab, Tabs } from "@mui/material";

import SettingsBox from "../component/settings-box/settings-box";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import CompareReleasesTool from "./tools/CompareReleasesTool";
import DepotVersionsTool from "./tools/DepotVersionsTool";
import HashFileTool from "./tools/HashFileTool";
import HashFolderTool from "./tools/HashFolderTool";
import ModsListTool from "./tools/ModsListTool";
import ModUpdatesTool from "./tools/ModUpdatesTool";
import SettingsTransferTool from "./tools/SettingsTransferTool";
import UpdateAssistant from "./tools/update/UpdateAssistant";

const CATEGORIES: { id: string; content: ReactNode }[] = [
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

/** Outil du petit-outils vers lequel l'assistant renvoie (« depot » = versions Steam). */
const TOOL_CATEGORY: Record<string, string> = { depot: "release", hash: "hash" };

/**
 * Petits outils masqués pour le moment (l'assistant couvre leurs usages) : passer à `true` pour les réafficher.
 * Ils restent montés dès qu'ils sont affichés, un calcul en cours n'est donc pas coupé.
 */
const SMALL_TOOLS_ENABLED = false as boolean;

export default function InstanceToolsTab() {
  const { t } = useTranslation();
  const [category, setCategory] = useState(CATEGORIES[0].id);
  const [showSmall, setShowSmall] = useState(false);
  const openSmallTool = (tool: string) => {
    setCategory(TOOL_CATEGORY[tool] ?? CATEGORIES[0].id);
    setShowSmall(true);
  };
  return (
    <>
      <UpdateAssistant onOpenSmallTool={SMALL_TOOLS_ENABLED ? openSmallTool : undefined} />
      {SMALL_TOOLS_ENABLED && (
        <>
      <SettingsBox warn={false} text={t("assistant.smallToolsHelp")}>
        <FormControlLabel control={<Switch checked={showSmall} onChange={(event) => setShowSmall(event.target.checked)} />} label={t("assistant.showSmallTools")} />
      </SettingsBox>
      {/* Monté en permanence (juste masqué) : un outil en cours (hash, téléchargement Steam…) n'est pas coupé. */}
      <Box hidden={!showSmall} sx={{ display: showSmall ? "block" : "none" }}>
        <Tabs value={category} onChange={(_event, next: string) => setCategory(next)} variant="scrollable" scrollButtons="auto" aria-label={t("tools.categories.label")} sx={{ mb: 1 }}>
          {CATEGORIES.map(({ id }) => (
            <Tab key={id} value={id} label={t(`tools.categories.${id}`)} />
          ))}
        </Tabs>
        {CATEGORIES.map(({ id, content }) => (
          <Box key={id} role="tabpanel" hidden={id !== category} sx={{ display: id === category ? "block" : "none" }}>
            {content}
          </Box>
        ))}
      </Box>
        </>
      )}
    </>
  );
}
