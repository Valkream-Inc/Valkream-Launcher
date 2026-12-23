/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Popup de l'encart serveur : maintenance (annoncée ou en cours), joueurs connectés, disponibilité récente
 * et bouton « Rejoindre » (steam://connect) quand le jeu s'y prête.
 */

import { Box, Typography } from "@mui/material";
import React from "react";
import { useTranslation } from "react-i18next";

import { agoParts } from "../../../../../../utils/ago";
import { localized } from "../../../../../../i18n";
import Popup from "../../../../component/popup/popup";
import { useInfos } from "../../../../context/infos.context";

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function ServerDetailsPopup({ open, onClose }: Props) {
  const { t } = useTranslation();
  const { serverInfos, maintenance, maintenanceStatus, availability, joinUrl } = useInfos();
  const online = serverInfos && serverInfos.status === "server online" ? serverInfos : null;
  const reachable = serverInfos && serverInfos.status === "server reachable" ? serverInfos : null;

  const ago = (at: number) => {
    const { unit, count } = agoParts(Date.now() - at);
    return t(unit === "minutes" ? "home.agoMinutes" : "home.agoHours", { count });
  };

  const maintenanceBlock =
    maintenance && maintenanceStatus && maintenanceStatus !== "none" ? (
      <Box sx={{ mb: 2 }}>
        <Typography sx={{ fontWeight: 700 }}>{t(maintenanceStatus === "upcoming" ? "home.maintenanceUpcoming" : "home.maintenance")}</Typography>
        {(localized(maintenance.description) || "").split("\n").map((line, index) => (
          <React.Fragment key={index}>
            {line}
            <br />
          </React.Fragment>
        ))}
        {maintenanceStatus === "upcoming" && maintenance.start_date && (
          <Typography variant="body2">{t("home.maintenanceStart", { date: new Date(maintenance.start_date).toLocaleString() })}</Typography>
        )}
        {maintenance.end_date && (
          <Typography variant="body2">{t("home.maintenanceEnd", { date: new Date(maintenance.end_date).toLocaleString() })}</Typography>
        )}
      </Box>
    ) : null;

  const message = (
    <Box sx={{ textAlign: "left", maxHeight: "50vh", overflowY: "auto", pr: 1 }}>
      {maintenanceBlock}
      <Typography sx={{ fontWeight: 700 }}>
        {online
          ? t("home.serverOnlineDetails", { online: online.players.online, max: online.players.max })
          : reachable
          ? t("home.serverReachableDetails", { ping: reachable.ping })
          : t("home.offline")}
      </Typography>
      {online && (online.playerNames?.length ?? 0) > 0 && (
        <Typography variant="body2" sx={{ mb: 1, userSelect: "text" }}>
          {online.playerNames?.join(", ")}
        </Typography>
      )}
      {online && online.playerNames?.length === 0 && online.players.online > 0 && (
        <Typography variant="body2" sx={{ mb: 1 }}>{t("home.playersHidden")}</Typography>
      )}
      {availability && (
        <Typography variant="body2">
          {t("home.availability", { pct: availability.uptimePct, since: ago(availability.since) })}
          {availability.lastChange && ` ${t(availability.lastChange.online ? "home.backOnline" : "home.wentOffline", { ago: ago(availability.lastChange.at) })}`}
        </Typography>
      )}
    </Box>
  );

  return (
    <Popup
      open={open}
      onClose={onClose}
      type="info"
      title={t("home.serverTitle")}
      message={message}
      buttons={[
        ...(joinUrl ? [{ text: t("home.join"), action: () => void window.electron_API.openLink(joinUrl), variant: "main" as const }] : []),
        { text: t("common.close"), action: onClose, variant: joinUrl ? ("secondary" as const) : ("main" as const) },
      ]}
    />
  );
}
