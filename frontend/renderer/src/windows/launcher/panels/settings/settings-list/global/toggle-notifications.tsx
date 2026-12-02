/**
 * @author Valkream Team
 * @license MIT-NC
 */

import type { ToggleChangeEvent } from "../settings-list.types";
import { Switch } from "@mui/material";
import { useEffect, useState } from "react";

import { enqueueSnackbar } from "notistack";
import { setNotificationsEnabled } from "../../../../../../utils/notify";
import SettingsBox from "../../component/settings-box/settings-box";
import { useTranslation } from "react-i18next";

function ToggleNotifications() {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(true);

  useEffect(() => {
    void window.electron_API.getSettings("notificationsEnabled").then(setChecked);
  }, []);

  const handleChange = async (event: ToggleChangeEvent) => {
    const enabled = event.target.checked;
    if (enabled === checked) return;
    setChecked(enabled);
    setNotificationsEnabled(enabled);
    await window.electron_API.setSettings("notificationsEnabled", enabled);
    enqueueSnackbar(enabled ? t("settings.notifications.on") : t("settings.notifications.off"), { variant: "info" });
  };

  return (
    <SettingsBox warn={false} text={t("settings.notifications.text")}>
      <Switch onChange={handleChange} checked={checked} />
      <span>{t("settings.notifications.label")}</span>
    </SettingsBox>
  );
}

export default ToggleNotifications;
