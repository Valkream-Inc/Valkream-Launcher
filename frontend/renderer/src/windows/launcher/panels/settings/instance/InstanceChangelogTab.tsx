/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Notes de version (affiché seulement si l'index du jeu en publie) : une section par version,
 * la plus récente ouverte. Les notes liées (.md) ne sont lues qu'à l'ouverture de la section.
 */

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Accordion, AccordionDetails, AccordionSummary, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { InstanceReport } from "@shared/types";

import { versionsNewestFirst } from "../../../../../instances/changelog";
import { useChangelog } from "../../../component/changelog/use-changelog";
import SimpleMarkdown from "../../home/component/buttons-bar/simple-markdown";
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

  return (
    <Accordion expanded={open} onChange={(_event, expanded) => setOpen(expanded)} disableGutters>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography sx={{ fontWeight: 700 }}>
          {version}
          {version === report.releaseVersion ? ` — ${t("changelog.current")}` : ""}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        {markdown === undefined ? <Typography variant="body2">{t("common.loading")}</Typography> : markdown ? <SimpleMarkdown source={markdown} /> : <Typography variant="body2">{t("changelog.unreadable")}</Typography>}
      </AccordionDetails>
    </Accordion>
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
