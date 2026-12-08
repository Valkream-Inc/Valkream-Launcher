/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Éditeur de la liste des contributeurs (`contributors.json` du jeu) : ajout, retrait, ordre, rôle par langue.
 */

import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { contributorsOf, contributorsToJson, type ContributorDraft } from "./linked-json";
import { Unavailable } from "./NotesStep";
import type { UpdateApi } from "./use-update-session";

const mono = { htmlInput: { spellCheck: false } } as const;
const EMPTY: ContributorDraft = { name: "", avatar: "", link: "", roleFr: "", roleEn: "" };
const KEYS = ["name", "avatar", "link", "roleFr", "roleEn"] as const;

export default function ContributorsBlock({ api, file }: { api: UpdateApi; file: UpdateApi["session"]["contributors"] }) {
  const { t } = useTranslation();
  if (!file) return <Unavailable api={api} what={t("assistant.contributors.title")} name="contributors" template="[]" />;
  const list = contributorsOf(file.text);
  if (!list) return <Alert severity="error">{t("assistant.notes.invalidJson", { file: file.link ?? "index" })}</Alert>;
  const write = (next: ContributorDraft[]) => api.setLinkedText("contributors", contributorsToJson(next));
  const move = (index: number, delta: number) => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    write(next);
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t("assistant.contributors.title", { count: list.length })}</Typography>
      {list.length === 0 && <Typography variant="body2" sx={{ opacity: 0.7 }}>{t("assistant.contributors.empty")}</Typography>}
      {list.map((item, index) => (
        <Stack key={`${index}:${item.name}`} spacing={1} className="ua-card">
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            {KEYS.map((key) => (
              <TextField
                key={key}
                size="small"
                label={t(`assistant.contributors.${key}`)}
                defaultValue={item[key]}
                error={key === "name" && !item.name.trim()}
                onBlur={(event) => event.target.value !== item[key] && write(list.map((entry, position) => (position === index ? { ...entry, [key]: event.target.value } : entry)))}
                slotProps={mono}
                sx={{ flex: key === "name" ? "1 1 160px" : "1 1 200px" }}
              />
            ))}
          </Stack>
          <Stack direction="row" spacing={1}>
            <Button size="small" disabled={index === 0} onClick={() => move(index, -1)}>{t("assistant.contributors.up")}</Button>
            <Button size="small" disabled={index === list.length - 1} onClick={() => move(index, 1)}>{t("assistant.contributors.down")}</Button>
            <Button size="small" color="warning" onClick={() => write(list.filter((_entry, position) => position !== index))}>{t("assistant.options.remove")}</Button>
          </Stack>
        </Stack>
      ))}
      <Button variant="outlined" size="small" sx={{ alignSelf: "flex-start" }} onClick={() => write([...list, EMPTY])}>{t("assistant.contributors.add")}</Button>
    </Stack>
  );
}
