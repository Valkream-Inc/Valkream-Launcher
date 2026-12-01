/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Aide (joueur) : dépannage des problèmes courants, en questions / réponses dépliables.
 */

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Accordion, AccordionDetails, AccordionSummary, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import SettingsTitle from "../component/settings-title/settings-title";

/** Identifiants des sujets : clés `help.<id>.title` / `help.<id>.body` dans les traductions. */
export const HELP_TOPICS = ["noLaunch", "steam", "folder", "firewall", "slow", "repair"] as const;

export default function InstanceHelpTab() {
  const { t } = useTranslation();
  return (
    <>
      <SettingsTitle warn={false}>{t("help.title")}</SettingsTitle>
      <Typography variant="body2" sx={{ mb: 1.5, opacity: 0.85 }}>
        {t("help.intro")}
      </Typography>
      {HELP_TOPICS.map((topic, index) => (
        <Accordion key={topic} disableGutters defaultExpanded={index === 0}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography sx={{ fontWeight: 700 }}>{t(`help.${topic}.title`)}</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
              {t(`help.${topic}.body`)}
            </Typography>
          </AccordionDetails>
        </Accordion>
      ))}
    </>
  );
}
