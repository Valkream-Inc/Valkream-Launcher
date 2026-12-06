/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Étape 3 : notes de la nouvelle version, événement et maintenance (formulaires + aperçu).
 * Les fichiers sont ceux du serveur (`games/<id>/config/…`) : seuls ceux qui changent sont réécrits.
 */

import { Alert, Box, Button, Chip, FormControlLabel, Stack, Switch, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import ContributorsBlock from "./ContributorsBlock";
import DateTimeField from "./DateTimeField";
import { formatDate, localizedPart, maintenancePreview, notesOf, parseObject, withField, withLocalized, withNotes } from "./linked-json";
import { buildPreChangelog, type EntryChange } from "./prechangelog";
import type { LinkedKey, LinkedText, UpdateApi } from "./use-update-session";

const mono = { htmlInput: { spellCheck: false } } as const;

/** Champ texte qui n'écrit qu'à la sortie du champ (pas de re-rendu à chaque lettre). */
function Field({ label, value, onCommit, multiline = false, placeholder }: { label: string; value: string; onCommit: (value: string) => void; multiline?: boolean; placeholder?: string }) {
  return <TextField key={value} size="small" label={label} defaultValue={value} placeholder={placeholder} multiline={multiline} minRows={multiline ? 2 : undefined} maxRows={8} onBlur={(event) => event.target.value !== value && onCommit(event.target.value)} slotProps={mono} sx={{ flex: 1, minWidth: 220 }} />;
}

/** Valeur absente de l'index : proposition de la créer (dans l'index, donc « en ligne »). */
export function Unavailable({ api, what, name, template }: { api: UpdateApi; what: string; name: LinkedKey; template: string }) {
  const { t } = useTranslation();
  if (!api.session.index) return <Alert severity="info">{t("assistant.notes.notEditable", { what })}</Alert>;
  return (
    <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => api.createInline(name, template)}>{t("assistant.notes.createInline")}</Button>}>
      {t("assistant.notes.absent", { what })}
    </Alert>
  );
}

function NotesBlock({ api, file, version }: { api: UpdateApi; file: LinkedText | null; version: string }) {
  const { t } = useTranslation();
  if (!file) return <Unavailable api={api} what={t("assistant.notes.changelog")} name="changelog" template="{}" />;
  const current = notesOf(file.text, version);
  const write = (fr: string, en: string) => api.setLinkedText("changelog", withNotes(file.text, version, fr, en));
  // Pré-changelog : jeu, configs, mods (ajoutés / mis à jour / retirés) d'après ce qui a changé dans l'assistant
  const generate = () => {
    const base = api.session.baseView;
    const changes: EntryChange[] = (api.session.view?.changes ?? []).map((change) => {
      const before = base?.entries.find((item) => item.tier === change.tier && item.entry === change.entry)?.version;
      const after = api.session.view?.entries.find((item) => item.tier === change.tier && item.entry === change.entry)?.version;
      return { ...change, from: before, to: after };
    });
    const mods = Object.fromEntries(Object.entries(api.session.modDiffs).map(([key, diff]) => [key.split("|")[1] ?? key, diff]));
    const join = (existing: string, added: string) => (added ? [existing.trim(), added].filter(Boolean).join("\n\n") : existing);
    write(join(current.fr, buildPreChangelog(changes, mods, "fr")), join(current.en, buildPreChangelog(changes, mods, "en")));
  };
  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2">{t("assistant.notes.changelogTitle", { version })}</Typography>
      <Button size="small" variant="outlined" sx={{ alignSelf: "flex-start" }} onClick={generate}>{t("assistant.notes.generate")}</Button>
      <Typography variant="caption">{t("assistant.notes.generateHelp")}</Typography>
      {!current.fr.trim() && <Alert severity="warning">{t("assistant.notes.missing", { version })}</Alert>}
      <Field label={t("assistant.notes.fr")} value={current.fr} multiline onCommit={(value) => write(value, current.en)} placeholder="- Nouveau : …&#10;- Correctif : …" />
      <Field label={t("assistant.notes.en")} value={current.en} multiline onCommit={(value) => write(current.fr, value)} />
    </Stack>
  );
}

function EventBlock({ api, file }: { api: UpdateApi; file: LinkedText | null }) {
  const { t, i18n } = useTranslation();
  if (!file) return <Unavailable api={api} what={t("assistant.notes.event")} name="event" template="{}" />;
  const data = parseObject(file.text);
  if (!data) return <Alert severity="error">{t("assistant.notes.invalidJson", { file: file.link ?? "index" })}</Alert>;
  const lang = i18n.language.startsWith("fr") ? "fr" : "en";
  const edit = (next: string) => api.setLinkedText("event", next);
  const name = localizedPart(data.name, lang) || localizedPart(data.name, "fr");
  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2">{t("assistant.notes.eventTitle")}</Typography>
      <FormControlLabel control={<Switch checked={data.enabled === true} onChange={(event) => edit(withField(file.text, "enabled", event.target.checked))} />} label={t("assistant.notes.enabled")} />
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Field label={t("assistant.notes.nameFr")} value={localizedPart(data.name, "fr")} onCommit={(value) => edit(withLocalized(file.text, "name", "fr", value))} />
        <Field label={t("assistant.notes.nameEn")} value={localizedPart(data.name, "en")} onCommit={(value) => edit(withLocalized(file.text, "name", "en", value))} />
      </Stack>
      <DateTimeField label={t("assistant.notes.date")} value={String(data.date ?? "")} onCommit={(value) => edit(withField(file.text, "date", value))} durations={[60, 180, 1440]} />
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Field label={t("assistant.notes.descFr")} value={localizedPart(data.description, "fr")} multiline onCommit={(value) => edit(withLocalized(file.text, "description", "fr", value))} />
        <Field label={t("assistant.notes.descEn")} value={localizedPart(data.description, "en")} multiline onCommit={(value) => edit(withLocalized(file.text, "description", "en", value))} />
      </Stack>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Field label={t("assistant.notes.image")} value={String(data.image ?? "")} onCommit={(value) => edit(withField(file.text, "image", value))} />
        <Field label={t("assistant.notes.link")} value={String(data.link ?? "")} onCommit={(value) => edit(withField(file.text, "link", value))} />
      </Stack>
      <Box className="ua-card ua-preview" sx={{ opacity: data.enabled === true ? 1 : 0.5 }} aria-label={t("assistant.notes.preview")}>
        <Typography variant="caption" sx={{ opacity: 0.7 }}>{t("assistant.notes.preview")}{data.enabled === true ? "" : ` · ${t("assistant.notes.hidden")}`}</Typography>
        <Typography sx={{ fontWeight: 700 }}>{name || t("assistant.notes.noName")}</Typography>
        {typeof data.date === "string" && data.date && <Typography variant="body2">{formatDate(data.date, lang)}</Typography>}
        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{localizedPart(data.description, lang) || localizedPart(data.description, "fr")}</Typography>
        {typeof data.link === "string" && data.link && <Typography variant="caption" sx={{ wordBreak: "break-all" }}>{data.link}</Typography>}
      </Box>
    </Stack>
  );
}

function MaintenanceBlock({ api, file }: { api: UpdateApi; file: LinkedText | null }) {
  const { t, i18n } = useTranslation();
  if (!file) return <Unavailable api={api} what={t("assistant.notes.maintenance")} name="maintenance" template="{}" />;
  const data = parseObject(file.text);
  if (!data) return <Alert severity="error">{t("assistant.notes.invalidJson", { file: file.link ?? "index" })}</Alert>;
  const lang = i18n.language.startsWith("fr") ? "fr" : "en";
  const edit = (next: string) => api.setLinkedText("maintenance", next);
  const status = maintenancePreview(data, Date.now());
  const description = localizedPart(data.description, lang) || localizedPart(data.description, "fr");
  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2">{t("assistant.notes.maintenanceTitle")}</Typography>
      <FormControlLabel control={<Switch checked={data.enabled === true} onChange={(event) => edit(withField(file.text, "enabled", event.target.checked))} />} label={t("assistant.notes.enabled")} />
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <DateTimeField label={t("assistant.notes.start")} value={String(data.start_date ?? "")} onCommit={(value) => edit(withField(file.text, "start_date", value))} durations={[30, 60, 180, 1440]} />
        <DateTimeField label={t("assistant.notes.end")} value={String(data.end_date ?? "")} base={String(data.start_date ?? "")} onCommit={(value) => edit(withField(file.text, "end_date", value))} />
      </Stack>
      {Number.isFinite(Date.parse(String(data.start_date))) && Number.isFinite(Date.parse(String(data.end_date))) && Date.parse(String(data.end_date)) <= Date.parse(String(data.start_date)) && (
        <Alert severity="warning">{t("assistant.notes.endBeforeStart")}</Alert>
      )}
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Field label={t("assistant.notes.descFr")} value={localizedPart(data.description, "fr")} multiline onCommit={(value) => edit(withLocalized(file.text, "description", "fr", value))} />
        <Field label={t("assistant.notes.descEn")} value={localizedPart(data.description, "en")} multiline onCommit={(value) => edit(withLocalized(file.text, "description", "en", value))} />
      </Stack>
      <Alert severity={status === "active" ? "error" : status === "upcoming" ? "warning" : "success"} icon={false}>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
          <Chip size="small" label={t(`assistant.notes.status.${status}`)} />
          <Typography variant="body2">{status === "none" ? t("assistant.notes.noMaintenance") : description}</Typography>
        </Box>
        {status !== "none" && (
          <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
            {data.start_date ? `${t("assistant.notes.start")} : ${formatDate(data.start_date, lang)} · ` : ""}
            {data.end_date ? `${t("assistant.notes.end")} : ${formatDate(data.end_date, lang)} · ` : ""}
            {status === "active" ? t("assistant.notes.blocked") : t("assistant.notes.announced")}
          </Typography>
        )}
      </Alert>
    </Stack>
  );
}

export default function NotesStep({ api }: { api: UpdateApi }) {
  const { session } = api;
  return (
    <Stack spacing={3}>
      <NotesBlock api={api} file={session.changelog} version={session.view?.version ?? ""} />
      <EventBlock api={api} file={session.event} />
      <MaintenanceBlock api={api} file={session.maintenance} />
      <ContributorsBlock api={api} file={session.contributors} />
    </Stack>
  );
}
