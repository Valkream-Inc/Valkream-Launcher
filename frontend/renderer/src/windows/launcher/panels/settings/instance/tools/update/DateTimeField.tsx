/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Sélecteur de date : l'admin choisit l'heure dans son fuseau (local, Québec, Paris, UTC), le fichier reçoit la
 * date ISO en UTC. Raccourcis « maintenant » et durées (+30 min…) calculés depuis un début, et rappel de l'heure
 * dans les autres fuseaux pour éviter les erreurs de décalage.
 */

import { Button, Chip, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import ThemedSelect, { Option } from "./ThemedSelect";
import { addMinutes, fromInputValue, nowIso, TIME_ZONES, toInputValue, type TimeZoneChoice } from "./dates";

const STORAGE_KEY = "valkream.admin.timezone";

const readZone = (): TimeZoneChoice => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return (TIME_ZONES as readonly string[]).includes(saved ?? "") ? (saved as TimeZoneChoice) : "local";
  } catch {
    return "local";
  }
};

/** Fuseau retenu pour tous les champs date (mémorisé par l'admin). */
const useZone = (): [TimeZoneChoice, (zone: TimeZoneChoice) => void] => {
  const [zone, setZone] = useState<TimeZoneChoice>(readZone);
  const change = (next: TimeZoneChoice) => {
    setZone(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Stockage indisponible : le choix reste valable pour cette session
    }
  };
  return [zone, change];
};

const show = (iso: string, zone: TimeZoneChoice, lang: string): string =>
  new Date(Date.parse(iso)).toLocaleString(lang, { dateStyle: "full", timeStyle: "short", timeZone: zone === "local" ? undefined : zone });

export default function DateTimeField({
  label,
  value,
  onCommit,
  base,
  durations = [30, 60, 120, 240],
}: {
  label: string;
  /** Date ISO actuelle du fichier (ou vide). */
  value: string;
  onCommit: (iso: string) => void;
  /** Début auquel s'ajoutent les durées (par défaut : maintenant). */
  base?: string;
  durations?: number[];
}) {
  const { t, i18n } = useTranslation();
  const [zone, setZone] = useZone();
  const valid = Number.isFinite(Date.parse(value));
  const lang = i18n.language.startsWith("fr") ? "fr-FR" : "en-GB";
  const from = base && Number.isFinite(Date.parse(base)) ? base : nowIso();
  const label_ = (item: TimeZoneChoice) => (item === "local" ? t("assistant.date.local") : item === "UTC" ? "UTC / GMT" : t(`assistant.date.zone.${item}`));

  return (
    <Stack spacing={0.75} sx={{ flex: 1, minWidth: 260 }}>
      <Stack direction="row" spacing={1}>
        <TextField
          key={`${value}|${zone}`}
          size="small"
          type="datetime-local"
          label={label}
          defaultValue={valid ? toInputValue(value, zone) : ""}
          onBlur={(event) => {
            // Une saisie incomplète donne "" : seul le bouton « Effacer » supprime la date
            const iso = fromInputValue(event.target.value, zone);
            if (iso && iso !== value) onCommit(iso);
          }}
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ flex: 1, colorScheme: "dark" }}
        />
        <ThemedSelect size="small" label={t("assistant.date.zoneLabel")} value={zone} onChange={(event) => setZone(event.target.value as TimeZoneChoice)} sx={{ minWidth: 150 }}>
          {TIME_ZONES.map((item) => (
            <Option key={item} value={item}>{label_(item)}</Option>
          ))}
        </ThemedSelect>
      </Stack>
      <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", rowGap: 0.5, alignItems: "center" }}>
        <Chip size="small" clickable label={t("assistant.date.now")} onClick={() => onCommit(nowIso())} />
        {durations.map((minutes) => (
          <Chip key={minutes} size="small" clickable variant="outlined" label={`${base ? "+" : t("assistant.date.in")} ${minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`}`} onClick={() => onCommit(addMinutes(from, minutes))} />
        ))}
        <Button size="small" color="inherit" disabled={!value} onClick={() => onCommit("")}>{t("assistant.date.clear")}</Button>
      </Stack>
      {value && !valid && <Typography variant="caption" color="warning.main">{t("assistant.date.invalid", { value })}</Typography>}
      {valid && (
        <Typography variant="caption" sx={{ opacity: 0.8, wordBreak: "break-word" }}>
          UTC : {value}
          {(["Europe/Paris", "America/Toronto"] as const).filter((item) => item !== zone).map((item) => ` · ${t(`assistant.date.zone.${item}`)} : ${new Date(Date.parse(value)).toLocaleString(lang, { dateStyle: "short", timeStyle: "short", timeZone: item })}`)}
          <br />
          {show(value, zone, lang)}
        </Typography>
      )}
    </Stack>
  );
}
