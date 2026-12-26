/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Entrées du latest : modifier, ajouter, désactiver / réactiver les entrées en commentaire.
 */

import { Alert, Box, Button, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import EntryCard from "./EntryCard";
import ThemedSelect, { Option } from "./ThemedSelect";
import { ENTRY_TYPES, prefillEntryFileOptions } from "./entry-helpers";
import type { EditOp } from "@shared/types";
import type { UpdateApi } from "./use-update-session";

const TIERS = ["game-base", "game-details"];

export default function EntriesStep({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const { session, busy, apply } = api;
  const view = session.view;
  const [tier, setTier] = useState(TIERS[1]);
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("zip_url");
  if (!view) return null;

  const exists = view.entries.some((item) => item.tier === tier && item.entry === name.trim()) || view.commented.some((item) => item.tier === tier && item.entry === name.trim());
  const fileDefaults = prefillEntryFileOptions(session.gameId, name.trim(), type, view.entries);

  return (
    <Stack spacing={1.5}>
      {view.entries.map((entry) => (
        <EntryCard key={`${entry.tier}|${entry.entry}`} entry={entry} api={api} />
      ))}

      {view.commented.length > 0 && (
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{t("assistant.entries.commentedTitle")}</Typography>
          {view.commented.map((item) => (
            <Stack key={`${item.tier}|${item.entry}`} direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="body2" sx={{ flex: 1, opacity: 0.8 }}>{item.tier} › {item.entry}{item.type ? ` (${item.type})` : ""}</Typography>
              <Button size="small" disabled={busy} onClick={() => apply([{ op: "comment", tier: item.tier, entry: item.entry, commented: false }])}>{t("assistant.entries.enable")}</Button>
            </Stack>
          ))}
        </Box>
      )}

      <Box className="ua-card">
        <Typography variant="subtitle2" sx={{ mb: 1 }}>{t("assistant.entries.addTitle")}</Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "flex-start" }}>
          <ThemedSelect size="small" sx={{ minWidth: 150 }} label={t("assistant.entries.tier")} value={tier} onChange={(event) => setTier(event.target.value)}>
            {TIERS.map((item) => (
              <Option key={item} value={item}>{item}</Option>
            ))}
          </ThemedSelect>
          <TextField size="small" label={t("assistant.entries.name")} value={name} onChange={(event) => setName(event.target.value)} error={exists} helperText={exists ? t("assistant.entries.exists") : t("assistant.entries.nameHelp")} />
          <ThemedSelect size="small" sx={{ minWidth: 230 }} label={t("assistant.entries.type")} value={type} onChange={(event) => setType(event.target.value)}>
            {ENTRY_TYPES.map((item) => (
              <Option key={item} value={item}>{item}</Option>
            ))}
          </ThemedSelect>
          <Button
            variant="contained"
            disabled={busy || exists || !/^[\w.-]+$/.test(name.trim())}
            onClick={async () => {
              const entry = name.trim();
              const ops: EditOp[] = [{ op: "add", tier, entry, type }];
              for (const [key, yaml] of Object.entries(fileDefaults.options)) ops.push({ op: "set", tier, entry, key, yaml });
              if (await apply(ops)) setName("");
            }}
          >
            {t("assistant.entries.add")}
          </Button>
        </Stack>
        {fileDefaults.template && (type === "zip_url" || type === "hash_url") && (
          <Typography variant="caption" sx={{ display: "block", mt: 1 }}>
            {t("assistant.entries.fileTemplate", { entry: fileDefaults.template.entry })}
          </Typography>
        )}
        {name.trim() && (session.remote?.entryNames.length ?? 0) > 0 && !session.remote?.entryNames.includes(name.trim()) && (
          <Alert severity="warning" sx={{ mt: 1 }}>{t("assistant.builder.unknownEntry", { entry: name.trim() })}</Alert>
        )}
        <Typography variant="caption" sx={{ display: "block", mt: 1 }}>{t("assistant.entries.addHint")}</Typography>
      </Box>
    </Stack>
  );
}
