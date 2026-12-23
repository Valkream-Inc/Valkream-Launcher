/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Éditeur de la liste de l'onglet Mods (`mods.json`) : ajout par lien, référence ou fichier.
 * Les entrées modpack peuvent aussi y générer leurs mods (voir `ModListPanel`) : les sources se cumulent.
 */

import { Alert, Avatar, Button, Stack, TextField, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ModsApi } from "@shared/types";

import { fail } from "../tool-helpers";
import ThemedSelect, { Option } from "./ThemedSelect";
import { Unavailable } from "./NotesStep";
import { mergeModsList } from "./linked-json";
import type { UpdateApi } from "./use-update-session";

type Item = { id?: string; name?: string; link?: string; icon?: string };

const parse = (text: string): Item[] | null => {
  try {
    const value: unknown = text.trim() ? JSON.parse(text) : [];
    return Array.isArray(value) ? (value as Item[]) : null;
  } catch {
    return null;
  }
};

export default function ModsListBlock({ api }: { api: UpdateApi }) {
  const { t } = useTranslation();
  const file = api.session.mods;
  const [input, setInput] = useState("");
  const [site, setSite] = useState<ModsApi>("thunderstore");
  const [community, setCommunity] = useState(() => (api.session.gameId.split("-")[0] ?? "").toLowerCase());
  const [working, setWorking] = useState(false);
  const changeSite = (value: string) => {
    if (value === "thunderstore" || value === "hexium" || value === "nexus" || value === "curseforge") setSite(value);
  };
  if (!file) return <Unavailable api={api} what={t("assistant.mods.listTitle")} name="mods" template="[]" />;
  const list = parse(file.text);
  if (!list) return <Alert severity="error">{t("assistant.notes.invalidJson", { file: file.link ?? "index" })}</Alert>;
  const write = (next: Item[]) => api.setLinkedText("mods", `${JSON.stringify(next, null, 2)}\n`);
  const move = (index: number, delta: number) => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    write(next);
  };

  const add = async () => {
    setWorking(true);
    try {
      const result = await window.electron_API.toolsModsList(input.trim(), site, undefined, false, community.trim() || undefined);
      const merged = mergeModsList(file.text, result.mods as unknown as Record<string, unknown>[]);
      if (merged === null) throw new Error(t("assistant.mods.listInvalid"));
      api.setLinkedText("mods", merged);
      setInput("");
      enqueueSnackbar(t("assistant.mods.listDone", { count: result.mods.length }), { variant: "success" });
      if (result.failed.length > 0) fail(new Error(result.failed.map((item) => `${item.id} : ${item.error}`).join("\n")));
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  const importFile = async () => {
    setWorking(true);
    try {
      const selected = await window.electron_API.toolsOpenModListFile();
      if (!selected) return;
      const result = await window.electron_API.toolsModsList(
        selected.text,
        site,
        undefined,
        false,
        community.trim() || undefined,
      );
      const merged = mergeModsList(file.text, result.mods as unknown as Record<string, unknown>[]);
      if (merged === null) throw new Error(t("assistant.mods.listInvalid"));
      api.setLinkedText("mods", merged);
      enqueueSnackbar(t("assistant.mods.listDone", { count: result.mods.length }), { variant: "success" });
      if (result.failed.length > 0) fail(new Error(result.failed.map((item) => `${item.id} : ${item.error}`).join("\n")));
    } catch (error) {
      fail(error);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t("assistant.mods.listTitleCount", { count: list.length })}</Typography>
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1, alignItems: "flex-start" }}>
        <TextField size="small" multiline={site === "curseforge"} minRows={site === "curseforge" ? 2 : undefined} sx={{ flex: "1 1 280px" }} label={t("assistant.mods.addAnyLabel")} placeholder={site === "curseforge" ? "12345-67890 · https://…" : "Auteur-Nom-1.0.0 · https://thunderstore.io/c/valheim/p/…"} value={input} onChange={(event) => setInput(event.target.value)} slotProps={{ htmlInput: { spellCheck: false } }} />
        <ThemedSelect size="small" sx={{ minWidth: 140 }} label="API" value={site} onChange={(event) => changeSite(event.target.value)}>
          <Option value="thunderstore">Thunderstore</Option>
          <Option value="hexium">Hexium</Option>
          <Option value="nexus">Nexus Mods</Option>
          <Option value="curseforge">CurseForge</Option>
        </ThemedSelect>
        {site !== "curseforge" && <TextField size="small" sx={{ width: 130 }} label={t("assistant.mods.community")} value={community} onChange={(event) => setCommunity(event.target.value)} slotProps={{ htmlInput: { spellCheck: false } }} />}
        <Button variant="contained" size="small" disabled={working || !input.trim()} onClick={add}>{t("assistant.mods.addAny")}</Button>
        <Button variant="outlined" size="small" disabled={working} onClick={importFile}>{t("assistant.mods.importFile")}</Button>
      </Stack>
      {list.length === 0 && <Typography variant="body2" sx={{ opacity: 0.7 }}>{t("assistant.mods.listEmpty")}</Typography>}
      {list.map((item, index) => (
        <Stack key={`${item.id ?? item.name}:${index}`} direction="row" spacing={1} sx={{ alignItems: "center" }} className="ua-card">
          <Avatar variant="rounded" src={item.icon} sx={{ width: 32, height: 32 }}>{(item.name ?? "?").slice(0, 1)}</Avatar>
          <Typography variant="body2" sx={{ flex: 1, wordBreak: "break-all" }}>{item.name ?? item.id}{item.id ? ` · ${item.id}` : ""}</Typography>
          <Button size="small" disabled={index === 0} onClick={() => move(index, -1)}>{t("assistant.contributors.up")}</Button>
          <Button size="small" disabled={index === list.length - 1} onClick={() => move(index, 1)}>{t("assistant.contributors.down")}</Button>
          <Button size="small" color="warning" onClick={() => write(list.filter((_item, position) => position !== index))}>{t("assistant.options.remove")}</Button>
        </Stack>
      ))}
    </Stack>
  );
}
