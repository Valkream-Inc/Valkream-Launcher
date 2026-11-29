/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Le jeu du joueur est absent ou d'une autre version (`steam_library`).
 * Message simple et sans jargon ; tout le reste (fonctionnement, autres solutions, infos de debug en mode dev)
 * est derrière « Plus de détails ». Pas de popup d'information supplémentaire.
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
  const [showDetails, setShowDetails] = useState(false);
  const { setError } = depot;

  // Nouveau problème (nouvelle tentative qui échoue) : les messages et choix de la tentative précédente disparaissent
  useEffect(() => {
    if (issue === null) return;
    setError(null);
    setShowDetails(false);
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

  const guide = issue ? buildSteamGuide(t as never, issue, devActive) : { main: "", details: "" };
  const hasDetails = guide.details !== "";
  // Sans DepotDownloader (ou détails ouverts), les actions classiques sont proposées
  const classicActions = !issue?.depotOnly && (!issue?.depotAvailable || showDetails);

  const content = (
    <Box sx={{ textAlign: "left", pr: 1 }}>
      <SimpleMarkdown source={guide.main} />
      {depot.running && (
        <DepotProgress step={depot.step} percent={depot.percent} qrLines={depot.qrLines} lines={depot.lines} showLog={devActive} />
      )}
      {hasDetails && !depot.running && (
        <>
          <Divider sx={{ my: 2 }} />
          <Button size="small" onClick={() => setShowDetails((value) => !value)} sx={{ textTransform: "none" }}>
            {t(showDetails ? "steam.lessDetails" : "steam.details")}
          </Button>
          {showDetails && <SimpleMarkdown source={guide.details} />}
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
            action: depot.running ? depot.cancel : depot.start,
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
    </>
  );
}
