/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { enqueueSnackbar } from "notistack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  SelectItemSettings,
  SelectSettings,
} from "../../component/select-settings/select-settings";
import { formatBytesPerSecond } from "../../../../../../i18n/format-bytes";
import SettingsBox from "../../component/settings-box/settings-box";

/** Limites proposées en Ko/s (0 = illimité). */
const LIMITS_KBPS = [0, 512, 1024, 2048, 5120, 10240, 20480, 51200];

const labelOf = (kbps: number, unlimited: string): string =>
  kbps === 0 ? unlimited : formatBytesPerSecond(kbps * 1024);

function SelectDownloadLimit() {
  const { t } = useTranslation();
  const [value, setValue] = useState(0);

  useEffect(() => {
    void window.electron_API.getSettings("downloadLimitKbps").then(setValue);
  }, []);

  const handleChange = async (event: { target: { value: unknown } }) => {
    const next = Number(event.target.value);
    if (!Number.isInteger(next) || next === value) return;
    setValue(next);
    await window.electron_API.setSettings("downloadLimitKbps", next);
    enqueueSnackbar(t("settings.downloadLimit.changed"), { variant: "info" });
  };

  // Valeur déjà enregistrée mais absente de la liste (réglage importé) : affichée quand même
  const options = LIMITS_KBPS.includes(value) ? LIMITS_KBPS : [...LIMITS_KBPS, value].sort((a, b) => a - b);

  return (
    <SettingsBox warn={false} text={t("settings.downloadLimit.text")}>
      <SelectSettings value={value} onChange={handleChange}>
        {options.map((kbps) => (
          <SelectItemSettings key={kbps} value={kbps}>
            {labelOf(kbps, t("settings.downloadLimit.unlimited"))}
          </SelectItemSettings>
        ))}
      </SelectSettings>
    </SettingsBox>
  );
}

export default SelectDownloadLimit;
