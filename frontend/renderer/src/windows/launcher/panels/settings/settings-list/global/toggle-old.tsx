/**
 * @author Valkream Team
 * @license MIT-NC
 */

import type { ToggleChangeEvent } from "../settings-list.types";
import { Switch } from "@mui/material";
import { useEffect, useState } from "react";

import { enqueueSnackbar } from "notistack";
import { useGames } from "../../../../context/games.context";
import SettingsBox from "../../component/settings-box/settings-box";
import { useTranslation } from "react-i18next";

function ToggleOld() {
  const { t } = useTranslation();
  const { refreshChannel } = useGames();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const loadSettings = async () => {
      const oldEnabled = await window.electron_API.getSettings("oldEnabled");
      setChecked(oldEnabled);
    };

    loadSettings();
  }, []);

  const handleChange = async (event: ToggleChangeEvent) => {
    const enabled = event.target.checked;
    if (enabled === checked) return;
    setChecked(enabled);
    await window.electron_API.setSettings("oldEnabled", enabled);
    // Le canal de l'installation active peut changer avec ce réglage
    await refreshChannel();
    enqueueSnackbar(
      enabled ? t("oldVersions.on") : t("oldVersions.off"),
      { variant: "success" }
    );
  };

  return (
    <SettingsBox
      warn={false}
      text={t("oldVersions.text")}
    >
      <Switch onChange={handleChange} checked={checked} />
      <span>{t("oldVersions.label")}</span>
    </SettingsBox>
  );
}

export default ToggleOld;
