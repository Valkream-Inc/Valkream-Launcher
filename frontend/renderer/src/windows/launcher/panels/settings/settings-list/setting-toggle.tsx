/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Réglage booléen générique (interrupteur) : lit et écrit `setting`, affiche `<prefix>.label` / `.text`
 * et confirme avec `<prefix>.on` / `.off`. Ajouter un nouveau toggle = un composant d'une ligne
 * (voir `toggle-notifications.tsx`) + la clé dans `Settings` et les 4 textes i18n (voir doc/contributing.md).
 */

import { Switch } from "@mui/material";
import type { BooleanSettingKey } from "@shared/types";
import { enqueueSnackbar } from "notistack";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import SettingsBox from "../component/settings-box/settings-box";
import type { ToggleChangeEvent } from "./settings-list.types";

export interface SettingToggleProps {
  setting: BooleanSettingKey;
  /** Préfixe i18n : `label`, `text`, `on`, `off`. */
  i18nPrefix: string;
  /** Encadré d'avertissement (réglage à risque). */
  warn?: boolean;
  variant?: "success" | "info";
  /** Valeur affichée avant la lecture du réglage. */
  initial?: boolean;
  /** Après la lecture initiale (ex : appliquer l'état au démarrage). */
  onLoaded?: (enabled: boolean) => void;
  /** Après l'enregistrement d'un changement (ex : relire le canal, couper la musique). */
  onChanged?: (enabled: boolean) => void | Promise<void>;
}

export default function SettingToggle({ setting, i18nPrefix, warn = false, variant = "info", initial = false, onLoaded, onChanged }: SettingToggleProps) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(initial);

  useEffect(() => {
    let alive = true;
    void window.electron_API.getSettings(setting).then((value) => {
      if (!alive) return;
      setChecked(value);
      onLoaded?.(value);
    });
    return () => {
      alive = false;
    };
    // `onLoaded` volontairement hors dépendances : lecture unique au montage
  }, [setting]);

  const handleChange = async (event: ToggleChangeEvent) => {
    const enabled = event.target.checked;
    if (enabled === checked) return;
    setChecked(enabled);
    await window.electron_API.setSettings(setting, enabled);
    await onChanged?.(enabled);
    enqueueSnackbar(t(`${i18nPrefix}.${enabled ? "on" : "off"}`), { variant });
  };

  return (
    <SettingsBox warn={warn} text={t(`${i18nPrefix}.text`)}>
      <Switch onChange={handleChange} checked={checked} />
      <span>{t(`${i18nPrefix}.label`)}</span>
    </SettingsBox>
  );
}
