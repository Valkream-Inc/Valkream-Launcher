/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useState } from "react";
import "./css/server-info.css";

import { useGames } from "../../../../context/games.context";

import ServerDetailsPopup from "./server-details-popup";
import { useInfos } from "../../../../context/infos.context";
import EventCard from "../event-card/event-card";
import { useTranslation } from "react-i18next";
import valkreamIcon from "../../../../../../assets/icon/Valkream-icon.png";

function ServerInfo() {
  const { t } = useTranslation();
  const { isLoading, serverInfos: rawServerInfos, maintenanceStatus } = useInfos();
  // Le contexte peut renvoyer `false` quand l'info est indisponible
  const serverInfos = rawServerInfos || null;
  const { actualInstance, actualChannel } = useGames();
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const isOnline = serverInfos?.status === "server online";
  const isTcpReachable = serverInfos?.status === "server reachable";

  // Determine the display based on the state
  const statusText = isLoading
    ? "--/--"
    : isOnline
    ? `${serverInfos.players.online}/${serverInfos.players.max}`
    : isTcpReachable
    ? "?/?"
    : "--/--";

  const pingText = isLoading
    ? ""
    : isOnline
    ? `(${serverInfos.ping} ms)`
    : isTcpReachable
    ? `(${serverInfos.ping} ms)`
    : "(...)";

  const handleClick = () => setIsPopupOpen(true);

  return (
    <>
      <ServerDetailsPopup open={isPopupOpen} onClose={() => setIsPopupOpen(false)} />
      <div className="server-infos-container" onClick={handleClick}>
        <div className="header-logo">
          <img
            src={valkreamIcon}
            className="logo-image"
            alt="logo"
          />
          <span className="logo-text">
            {actualInstance.serverLabel ?? actualInstance.name}
            {actualChannel !== "stable" && ` (${actualChannel})`}
          </span>
          <span className="server-players">{statusText}</span>
        </div>
        <div>
          <span className="server-infos">
            {isLoading
              ? t("home.loading")
              : maintenanceStatus === "active"
              ? t("home.inMaintenance")
              : maintenanceStatus === "upcoming"
              ? t("home.maintenanceUpcoming")
              : isOnline || isTcpReachable
              ? t("home.online")
              : t("home.offline")}
          </span>
          <span className="server-ping"> {pingText}</span>
        </div>
      </div>
      <EventCard />
    </>
  );
}

export default ServerInfo;
