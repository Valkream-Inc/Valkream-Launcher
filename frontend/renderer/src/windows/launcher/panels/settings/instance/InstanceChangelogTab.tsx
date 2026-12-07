/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Notes de version (affiché seulement si l'index du jeu en publie) : une section par version,
 * la plus récente ouverte. Les notes liées (.md) ne sont lues qu'à l'ouverture de la section.
 */

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, ButtonBase, Chip, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { InstanceReport } from "@shared/types";

import { versionsNewestFirst } from "../../../../../instances/changelog";
import { useChangelog } from "../../../component/changelog/use-changelog";
import SimpleMarkdown from "../../home/component/buttons-bar/simple-markdown";
import SettingsBox from "../component/settings-box/settings-box";
import SettingsTitle from "../component/settings-title/settings-title";

function VersionNotes({ version, report, defaultExpanded }: { version: string; report: InstanceReport; defaultExpanded: boolean }) {
  const { t } = useTranslation();
  const load = useChangelog();
  const [open, setOpen] = useState(defaultExpanded);
  const [markdown, setMarkdown] = useState<string | null | undefined>(undefined);
  const notes = report.changelog[version];

  useEffect(() => {
    if (!open || markdown !== undefined) return;
    let alive = true;
    void load(notes).then((text) => alive && setMarkdown(text));
    return () => {
      alive = false;
    };
  }, [open, markdown, load, notes]);

  const current = version === report.releaseVersion;
  return (
    <SettingsBox warn={false} layout="column">
      <ButtonBase
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        sx={{ width: "100%", justifyContent: "space-between", color: "inherit", textAlign: "left", font: "inherit", borderRadius: 1 }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography sx={{ fontWeight: 700, fontSize: "1.1rem", color: "inherit" }}>{version}</Typography>
          {current && <Chip size="small" color="success" label={t("changelog.current")} />}
        </Box>
        <ExpandMoreIcon sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
      </ButtonBase>
      {open && (
        <Box sx={{ "& .MuiTypography-root": { color: "inherit" }, "& code": { background: "var(--background-transparent)", borderRadius: "4px", px: 0.5 } }}>
          {markdown === undefined ? <Typography variant="body2">{t("common.loading")}</Typography> : markdown ? <SimpleMarkdown source={markdown} /> : <Typography variant="body2">{t("changelog.unreadable")}</Typography>}
        </Box>
      )}
    </SettingsBox>
  );
}

export default function InstanceChangelogTab({ report }: { report: InstanceReport }) {
  const { t } = useTranslation();
  const versions = useMemo(() => versionsNewestFirst(report.changelog), [report.changelog]);
  return (
    <>
      <SettingsTitle warn={false}>{t("changelog.title")}</SettingsTitle>
      {versions.map((version, index) => (
        <VersionNotes key={version} version={version} report={report} defaultExpanded={index === 0} />
      ))}
    </>
  );
}
