/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Le jeu du joueur est absent ou d'une autre version (`steam_library`).
 * - Solution recommandée, mise en avant : DepotDownloader (version exacte téléchargée depuis Steam, connexion par
 *   QR code avec l'application mobile Steam et Steam Guard). Les prérequis sont annoncés d'emblée.
 * - Autres solutions, repliées derrière « Voir d'autres solutions » pour qui ne veut pas scanner de QR code :
 *   mode d'emploi pour installer la bonne version dans Steam, ou localiser une installation existante.
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { buildSteamGuide } from "@/src/i18n/steam-guide";
import { Alert, Box, Button, Divider } from "@mui/material";
import type { Channel, InstanceId, SteamSourceIssue } from "@shared/types";

import { ipcErrorMessage } from "../../../../../../i18n/ipc-error";
import Popup from "../../../../component/popup/popup";
import type { PopupButton } from "../../../../component/popup/popup.types";
import { useAction } from "../../../../context/action.context";
import DepotProgress from "./depot-progress";
import SimpleMarkdown from "./simple-markdown";
import { useDepotRun, type DepotRunState } from "./use-depot-run";

export type { DepotRunState };

interface Props {
  issue: SteamSourceIssue | null;
  /** Popup affiché (le joueur peut le masquer : un téléchargement en cours continue). */
  open: boolean;
  onDepotState?: (state: DepotRunState) => void;
  instanceId: InstanceId;
  channel: Channel;
  onClose: () => void;
  /** Une source est prête : on relance l'installation. */
  onRetry: () => void;
}

export default function SteamSourceDialog({ issue, open, onDepotState, instanceId, channel, onClose, onRetry }: Props) {
  const { t } = useTranslation();
  const { devActive } = useAction();
  const depot = useDepotRun({ instanceId, channel, onDepotState, onRetry });
  const [showOthers, setShowOthers] = useState(false);
  const { setError } = depot;

  // Nouveau problème (nouvelle tentative qui échoue) : les messages et choix de la tentative précédente disparaissent
  useEffect(() => {
    if (issue === null) return;
    setError(null);
    setShowOthers(false);
  }, [issue]);

  const pickFolder = async () => {
    setError(null);
    try {
      if (await window.electron_API.pickInstanceSource(instanceId, channel)) onRetry();
    } catch (err) {
      setError(ipcErrorMessage(err));
    }
  };

  const retry = () => {
    setError(null);
    onRetry();
  };

  const handleClose = () => {
    depot.stopIfBeforeDownload();
    onClose();
  };

  const guide = issue ? buildSteamGuide(t as never, issue) : { main: "", others: "" };
  const hasOthers = guide.others !== "";
  // Sans DepotDownloader (ou une fois « autres solutions » ouvert), les actions classiques sont proposées
  const classicActions = !issue?.depotOnly && (!issue?.depotAvailable || showOthers);

  const content = (
    <Box sx={{ textAlign: "left", pr: 1 }}>
      <SimpleMarkdown source={guide.main} />
      {depot.running && (
        <DepotProgress step={depot.step} percent={depot.percent} qrLines={depot.qrLines} lines={depot.lines} showLog={devActive} />
      )}
      {hasOthers && !depot.running && (
        <>
          <Divider sx={{ my: 2 }} />
          <Button size="small" onClick={() => setShowOthers((value) => !value)} sx={{ textTransform: "none" }}>
            {t(showOthers ? "steam.hideOthers" : "steam.showOthers")}
          </Button>
          {showOthers && <SimpleMarkdown source={guide.others} />}
        </>
      )}
      {depot.error && (
        <Alert severity="error" variant="outlined" sx={{ mt: 2, color: "inherit" }}>
          {depot.error}
        </Alert>
      )}
    </Box>
  );

  const buttons: PopupButton[] = [
    ...(issue?.depotAvailable
      ? [
          {
            text: depot.running ? t("steam.cancelDepot") : t(issue.depotOnly ? "steam.depotOnly" : "steam.depot"),
            action: depot.running ? depot.cancel : depot.ask,
            variant: "main" as const,
          },
        ]
      : []),
    ...(classicActions
      ? [
          { text: t("steam.pick"), action: pickFolder, variant: "secondary" as const, disabled: depot.running },
          { text: t("steam.retry"), action: retry, variant: "secondary" as const, disabled: depot.running },
        ]
      : []),
    {
      // Pendant un téléchargement, fermer masque seulement le popup : le bouton principal le rouvre
      text: depot.running && !depot.beforeDownload ? t("steam.hide") : t("common.close"),
      action: handleClose,
      variant: "secondary",
    },
  ];

  const info = depot.info;
  const infoMessage = info && (
    <Box sx={{ textAlign: "left" }}>
      <SimpleMarkdown
        source={[
          t("steam.info.what"),
          t("steam.info.source", { url: info.sourceUrl }),
          `## ${t("steam.info.title")}`,
          t("steam.info.step1", { version: info.version || t("steam.info.notConfigured"), dir: info.toolsDir }),
          t("steam.info.step2"),
          t("steam.info.step3", { dir: info.downloadDir }),
          t("steam.info.step4"),
          t("steam.info.cancel"),
        ].join("\n")}
      />
    </Box>
  );

  return (
    <>
      <Popup
        open={open && issue !== null}
        onClose={handleClose}
        type={depot.error ? "error" : "warning"}
        title={t("steam.dialogTitle")}
        message={content}
        buttons={buttons}
      />
      <Popup
        open={info !== null}
        onClose={depot.dismissInfo}
        type="info"
        title={t("steam.infoTitle")}
        message={infoMessage}
        buttons={[
          { text: t("steam.infoContinue"), action: depot.acceptInfo, variant: "main" },
          { text: t("common.cancel"), action: depot.dismissInfo, variant: "secondary" },
        ]}
      />
    </>
  );
}
