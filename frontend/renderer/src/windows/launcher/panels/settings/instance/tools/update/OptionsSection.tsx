/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Options d'une entrée, générées depuis le catalogue du main (`toolsEntryOptions`) : une ligne par option présente
 * (chaîne, valeur par plateforme, liste ou YAML libre selon la valeur), ajout d'une option du catalogue ou
 * personnalisée, alertes sur les options inconnues ou inadaptées au type. Un paramètre ajouté au catalogue
 * apparaît ici sans toucher à ce fichier.
 */

import { Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EntryOptionSpec, EntryView } from "@shared/types";

import { fail } from "../tool-helpers";
import { listToYaml, optionShape, PLATFORM_KEYS, platformTableToYaml, readPlatformTable, scalarString, simpleList } from "./entry-helpers";
import type { UpdateApi } from "./use-update-session";

const mono = { htmlInput: { spellCheck: false, style: { fontFamily: "monospace", fontSize: 12 } } } as const;

let catalogCache: Promise<EntryOptionSpec[]> | null = null;
/** Catalogue lu une seule fois (il ne change pas pendant l'exécution). */
export const useOptionCatalog = (): EntryOptionSpec[] => {
  const [specs, setSpecs] = useState<EntryOptionSpec[]>([]);
  useEffect(() => {
    catalogCache ??= window.electron_API.toolsEntryOptions();
    catalogCache.then(setSpecs).catch((error) => {
      catalogCache = null;
      fail(error);
    });
  }, []);
  return specs;
};

const appliesTo = (spec: EntryOptionSpec, type: string): boolean => spec.types.includes("*") || spec.types.includes(type);

const FALLBACK: Omit<EntryOptionSpec, "key"> = { kind: "yaml", types: ["*"], perPlatform: false, requiredFor: [], example: "" };

function OptionRow({ spec, known, entry, value, api }: { spec: EntryOptionSpec; known: boolean; entry: EntryView; value: string; api: UpdateApi }) {
  const { t, i18n } = useTranslation();
  const { busy, apply } = api;
  const [draft, setDraft] = useState<string | null>(null);
  const ref = { tier: entry.tier, entry: entry.entry };
  const write = (yaml?: string) => apply([{ op: "set", ...ref, key: spec.key, yaml }]);
  const shape = optionShape(spec, value);
  const description = i18n.exists(`assistant.options.desc.${spec.key}`) ? t(`assistant.options.desc.${spec.key}`) : "";
  const table = readPlatformTable(value) ?? {};
  const scalar = scalarString(value) ?? "";
  const required = spec.requiredFor.includes("*") || spec.requiredFor.includes(entry.type);

  return (
    <Box sx={{ p: 1.25, borderRadius: 1, border: "1px solid", borderColor: "divider" }}>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
          <Typography sx={{ fontFamily: "monospace", fontWeight: 700 }}>{spec.key}</Typography>
          {required && <Chip size="small" color="info" label={t("assistant.options.required")} />}
          {!known && <Chip size="small" color="warning" label={t("assistant.options.unknown")} />}
          {known && !appliesTo(spec, entry.type) && <Chip size="small" color="warning" label={t("assistant.options.notForType", { type: entry.type })} />}
          <Box sx={{ flex: 1 }} />
          {shape === "text" && spec.perPlatform && (
            <Button size="small" disabled={busy} onClick={() => write(platformTableToYaml({ win32: scalar, linux: scalar, darwin: scalar }))}>{t("assistant.options.splitPlatforms")}</Button>
          )}
          {shape === "platform" && (
            <Button size="small" disabled={busy} onClick={() => write(JSON.stringify(Object.values(table)[0] ?? ""))}>{t("assistant.options.singleValue")}</Button>
          )}
          <Button size="small" color="warning" disabled={busy} onClick={() => write(undefined)}>{t("assistant.options.remove")}</Button>
        </Stack>
        {description && <Typography variant="caption" sx={{ opacity: 0.75 }}>{description}</Typography>}

        {shape === "text" && (
          <TextField key={value} size="small" defaultValue={scalar} disabled={busy} slotProps={mono} onBlur={(event) => event.target.value !== scalar && void write(JSON.stringify(event.target.value))} />
        )}
        {shape === "platform" && (
          <Stack spacing={1}>
            {PLATFORM_KEYS.map((platform) => (
              <TextField
                key={`${platform}:${table[platform] ?? ""}`}
                size="small"
                label={platform}
                defaultValue={table[platform] ?? ""}
                disabled={busy}
                slotProps={mono}
                onBlur={(event) => event.target.value !== (table[platform] ?? "") && void write(platformTableToYaml({ ...table, [platform]: event.target.value }))}
              />
            ))}
          </Stack>
        )}
        {shape === "lines" && (
          <TextField
            key={value}
            size="small"
            multiline
            minRows={1}
            maxRows={8}
            defaultValue={(simpleList(value) ?? []).join("\n")}
            helperText={t("assistant.entries.listHelp")}
            disabled={busy}
            slotProps={mono}
            onBlur={(event) => {
              const next = listToYaml(event.target.value.split(/\r?\n/));
              if (next !== listToYaml(simpleList(value) ?? [])) void write(next);
            }}
          />
        )}
        {shape === "yaml" && (
          <Stack spacing={1}>
            <TextField multiline minRows={2} maxRows={12} size="small" value={draft ?? value} onChange={(event) => setDraft(event.target.value)} helperText={t("assistant.entries.yamlHelp")} slotProps={mono} />
            <Box>
              <Button size="small" variant="outlined" disabled={busy || draft === null} onClick={async () => { if (await write(draft!.trim() ? draft! : undefined)) setDraft(null); }}>{t("assistant.entries.applyYaml")}</Button>
            </Box>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

export default function OptionsSection({ entry, api, specs }: { entry: EntryView; api: UpdateApi; specs: EntryOptionSpec[] }) {
  const { t } = useTranslation();
  const { busy, apply } = api;
  const [choice, setChoice] = useState("");
  const [custom, setCustom] = useState("");
  // `version` et `type` ont leur propre champ en haut de la carte
  const shown = Object.keys(entry.yaml).filter((key) => key !== "version" && key !== "type");
  const catalog = new Map(specs.map((spec) => [spec.key, spec]));
  const present = new Set(Object.keys(entry.yaml));
  const addable = specs
    .filter((spec) => !present.has(spec.key) && spec.key !== "version" && spec.key !== "type")
    .sort((a, b) => Number(appliesTo(b, entry.type)) - Number(appliesTo(a, entry.type)) || Number(b.requiredFor.includes(entry.type)) - Number(a.requiredFor.includes(entry.type)));
  const missingRequired = addable.filter((spec) => spec.requiredFor.includes(entry.type));
  const customValid = /^[A-Za-z_][\w-]*$/.test(custom) && !present.has(custom);

  const add = async (key: string, example: string) => {
    if (await apply([{ op: "set", tier: entry.tier, entry: entry.entry, key, yaml: example || '""' }])) {
      setChoice("");
      setCustom("");
    }
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t("assistant.options.title")}</Typography>
      {entry.issues.map((message) => (
        <Alert key={message} severity="error">{message}</Alert>
      ))}
      {missingRequired.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "center" }}>
          <Typography variant="caption">{t("assistant.options.missingRequired")}</Typography>
          {missingRequired.map((spec) => (
            <Chip key={spec.key} size="small" color="info" clickable disabled={busy} label={`+ ${spec.key}`} onClick={() => void add(spec.key, spec.example)} />
          ))}
        </Stack>
      )}
      {shown.map((key) => (
        <OptionRow key={key} spec={catalog.get(key) ?? { key, ...FALLBACK }} known={catalog.has(key)} entry={entry} value={entry.yaml[key]} api={api} />
      ))}
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "flex-start" }}>
        <TextField select size="small" sx={{ minWidth: 240 }} label={t("assistant.options.add")} value={choice} onChange={(event) => setChoice(event.target.value)} disabled={busy}>
          {addable.map((spec) => (
            <MenuItem key={spec.key} value={spec.key}>{spec.key}{appliesTo(spec, entry.type) ? "" : ` (${t("assistant.options.otherType")})`}</MenuItem>
          ))}
        </TextField>
        <Button variant="outlined" size="small" sx={{ mt: 0.5 }} disabled={busy || !choice} onClick={() => void add(choice, catalog.get(choice)?.example ?? "")}>{t("assistant.entries.add")}</Button>
        <TextField size="small" label={t("assistant.options.custom")} value={custom} onChange={(event) => setCustom(event.target.value)} disabled={busy} helperText={custom && !customValid ? t("assistant.options.customInvalid") : t("assistant.options.customHelp")} error={Boolean(custom) && !customValid} slotProps={mono} />
        <Button variant="outlined" size="small" sx={{ mt: 0.5 }} disabled={busy || !customValid} onClick={() => void add(custom, '""')}>{t("assistant.entries.add")}</Button>
      </Stack>
    </Stack>
  );
}
