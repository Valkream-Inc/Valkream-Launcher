/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Outil : assistant de publication d'un latest (ex : `latest.beta.yml`) en 5 étapes :
 * 1. choisir le fichier ; 2. calculer le hash d'un dossier et l'écrire dans une entrée (autant de fois que besoin) ;
 * 3. incrémenter la version ; 4. vérifier que les liens répondent ; 5. enregistrer le fichier (et l'ancien, daté).
 * Tout se fait sur le texte du fichier (commentaires conservés) : rien n'est écrit avant l'étape 5.
 */

import { Box, Button, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { enqueueSnackbar } from "notistack";
import { useMemo, useState } from "react";
import type { ToolsLinkCheck } from "@shared/types";
import { useTranslation } from "react-i18next";
import { archiveName, type BumpPart, bumpLatest } from "../../../../../../instances/bump-latest";
import { listEntries, setEntryHash } from "../../../../../../instances/latest-hash";
import SettingsBox from "../../component/settings-box/settings-box";
import SettingsTitle from "../../component/settings-title/settings-title";
import { fail, save, Step, ToolProgress, useToolProgress } from "./tool-helpers";

interface Applied {
  entry: string;
  hash: string;
}

export default function PublishTool() {
  const { t } = useTranslation();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [text, setText] = useState("");
  const [entry, setEntry] = useState("");
  const [applied, setApplied] = useState<Applied[]>([]);
  const [part, setPart] = useState<BumpPart>("patch");
  const [bumped, setBumped] = useState<{ from: string; to: string } | null>(null);
  const [links, setLinks] = useState<ToolsLinkCheck[] | null>(null);
  const [busy, setBusy] = useState<"hash" | "links" | null>(null);
  const progress = useToolProgress("hash", busy === "hash");

  const entries = useMemo(() => listEntries(text), [text]);
  const broken = links?.filter((item) => !item.ok) ?? [];

  const run = async (kind: "hash" | "links", action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  };

  const reset = (next: string) => {
    setText(next);
    setLinks(null); // le fichier a changé : les liens sont à revérifier
  };

  const pick = async () => {
    try {
      const picked = await window.electron_API.toolsOpenTextFile();
      if (!picked) return;
      setFile(picked);
      setText(picked.text);
      setEntry("");
      setApplied([]);
      setBumped(null);
      setLinks(null);
    } catch (error) {
      fail(error);
    }
  };

  const hashInto = () =>
    run("hash", async () => {
      const summary = await window.electron_API.toolsHashFolder([]);
      if (!summary || !entry) return;
      const [tier, name] = entry.split("|");
      const next = setEntryHash(text, { tier, entry: name }, summary.hash);
      if (!next) return void enqueueSnackbar(t("tools.writeHashMissing"), { variant: "error" });
      reset(next);
      setApplied((current) => [...current.filter((item) => item.entry !== `${tier}.${name}`), { entry: `${tier}.${name}`, hash: summary.hash }]);
    });

  const bump = () => {
    if (!file) return;
    // Toujours depuis la version d'origine du fichier + les hash écrits : on ne monte la version qu'une fois
    let base = file.text;
    for (const item of applied) {
      const [tier, name] = item.entry.split(".");
      base = setEntryHash(base, { tier, entry: name }, item.hash) ?? base;
    }
    const result = bumpLatest(base, part, new Date(), false);
    if (!result) return void enqueueSnackbar(t("tools.bumpInvalid"), { variant: "error" });
    reset(result.text);
    setBumped({ from: result.from, to: result.to });
  };

  const check = () =>
    run("links", async () => {
      if (!file) return;
      setLinks(await window.electron_API.toolsCheckLinks({ name: file.name, text }));
    });

  return (
    <>
      <SettingsTitle warn={false}>{t("tools.publishTitle")}</SettingsTitle>
      <SettingsBox warn={false}>
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          <Typography variant="body2">{t("tools.publishHelp")}</Typography>

          <Step index={1} label={t("tools.publishStepFile")} />
          <Button variant="outlined" onClick={pick} sx={{ alignSelf: "flex-start" }}>
            {file?.name ?? t("tools.bumpPick")}
          </Button>

          {file && (
            <>
              <Step index={2} label={t("tools.publishStepHash")} />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <TextField select size="small" sx={{ minWidth: 220 }} label={t("tools.writeHashEntry")} value={entry} onChange={(event) => setEntry(event.target.value)}>
                  {entries.map((item) => (
                    <MenuItem key={`${item.tier}|${item.entry}`} value={`${item.tier}|${item.entry}`}>
                      {item.tier} › {item.entry}
                    </MenuItem>
                  ))}
                </TextField>
                <Button variant="contained" disabled={!entry || busy !== null} onClick={hashInto}>
                  {busy === "hash" ? t("tools.computing") : t("tools.publishHashFolder")}
                </Button>
              </Box>
              <ToolProgress running={busy === "hash"} progress={progress} />
              {applied.map((item) => (
                <Typography key={item.entry} variant="caption" sx={{ wordBreak: "break-all", userSelect: "text" }}>
                  {item.entry} → {item.hash}
                </Typography>
              ))}

              <Step index={3} label={t("tools.publishStepVersion")} />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
                <ToggleButtonGroup exclusive size="small" value={part} onChange={(_event, next: BumpPart | null) => next && setPart(next)}>
                  {(["patch", "minor", "major"] as const).map((item) => (
                    <ToggleButton key={item} value={item}>
                      {t(`tools.bump.${item}`)}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <Button variant="contained" disabled={busy !== null} onClick={bump}>
                  {t("tools.publishBump")}
                </Button>
              </Box>
              {bumped && (
                <Typography variant="body2">
                  <b>{bumped.from}</b> → <b>{bumped.to}</b>
                </Typography>
              )}

              <Step index={4} label={t("tools.publishStepLinks")} />
              <Button variant="contained" disabled={busy !== null} onClick={check} sx={{ alignSelf: "flex-start" }}>
                {busy === "links" ? t("tools.publishChecking") : t("tools.publishCheck")}
              </Button>
              {links && (
                <>
                  <Typography variant="body2" color={broken.length > 0 ? "error" : "success.main"}>
                    {broken.length > 0
                      ? t("tools.publishLinksBroken", { count: broken.length, total: links.length })
                      : t("tools.publishLinksOk", { count: links.length })}
                  </Typography>
                  {broken.map((item) => (
                    <Typography key={`${item.entry}|${item.url}`} variant="caption" color="error" sx={{ wordBreak: "break-all", userSelect: "text" }}>
                      {item.entry} · {item.url} — {item.error}
                    </Typography>
                  ))}
                </>
              )}

              <Step index={5} label={t("tools.publishStepSave")} />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button variant="contained" color={broken.length > 0 || !links ? "warning" : "primary"} disabled={busy !== null} onClick={() => save(file.name, text)}>
                  {links && broken.length === 0 ? t("tools.bumpSave") : t("tools.publishSaveAnyway")}
                </Button>
                {bumped && (
                  <Button variant="outlined" onClick={() => save(archiveName(file.name, bumped.from), file.text)}>
                    {t("tools.bumpArchive", { name: archiveName(file.name, bumped.from) })}
                  </Button>
                )}
              </Box>
              {(!links || !bumped) && <Typography variant="caption">{t("tools.publishWarn", { missing: [!bumped && t("tools.publishMissingBump"), !links && t("tools.publishMissingLinks")].filter(Boolean).join(", ") })}</Typography>}
            </>
          )}
        </Stack>
      </SettingsBox>
    </>
  );
}
