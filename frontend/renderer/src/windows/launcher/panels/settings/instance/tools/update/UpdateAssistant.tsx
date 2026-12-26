/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Assistant de mise à jour (admin) : la version est choisie avant l'édition ; elle est appliquée au résumé afin
 * que les versions des entrées modifiées soient aussi incrémentées.
 */

import { Button, Step, StepButton, Stepper, Typography } from "@mui/material";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import SettingsBox from "../../../component/settings-box/settings-box";
import SettingsTitle from "../../../component/settings-title/settings-title";
import GameStep from "./GameStep";
import IndexStep from "./IndexStep";
import EntriesStep from "./EntriesStep";
import ModsStep from "./ModsStep";
import NotesStep from "./NotesStep";
import SourceStep from "./SourceStep";
import SummaryStep from "./SummaryStep";
import VersionStep from "./VersionStep";
import { useUpdateSession } from "./use-update-session";
import "./update-assistant.css";

const STEPS = ["game", "index", "source", "version", "entries", "mods", "notes", "summary"] as const;

export default function UpdateAssistant() {
  const { t } = useTranslation();
  const session = useUpdateSession();
  const [step, setStep] = useState(0);
  // « Recommencer » vide la session ET revient à la première étape
  const api = { ...session, reset: () => { session.reset(); setStep(0); } };
  // Jeu → Index → Source : l'index suffit ; version et étapes suivantes demandent un latest chargé
  const hasIndex = api.session.index !== null;
  const hasLatest = api.session.view !== null;
  const reachable = (position: number): boolean => position === 0 || (position <= 2 ? hasIndex : hasLatest);

  const pages: Record<(typeof STEPS)[number], ReactNode> = {
    game: <GameStep api={api} />,
    index: <IndexStep api={api} />,
    source: <SourceStep api={api} />,
    version: <VersionStep api={api} />,
    entries: <EntriesStep api={api} />,
    mods: <ModsStep api={api} />,
    notes: <NotesStep api={api} />,
    summary: <SummaryStep api={api} />,
  };

  return (
    <>
      <SettingsTitle warn={false}>{t("assistant.title")}</SettingsTitle>
      <SettingsBox warn={false}>
        <div className="ua-stack">
          <Typography variant="body2">{t("assistant.intro")}</Typography>
          <Stepper nonLinear activeStep={step} alternativeLabel>
            {STEPS.map((id, index) => (
              <Step key={id} completed={reachable(index) && index < step}>
                <StepButton disabled={!reachable(index)} onClick={() => setStep(index)}>{t(`assistant.steps.${id}`)}</StepButton>
              </Step>
            ))}
          </Stepper>
        </div>
      </SettingsBox>
      {/* Étapes gardées montées : on ne perd pas ce qui est saisi en naviguant. */}
      {STEPS.map((id, index) =>
        !reachable(index) ? null : (
          <div key={id} hidden={step !== index}>
            <SettingsTitle warn={false}>{index + 1}. {t(`assistant.steps.${id}`)}</SettingsTitle>
            <SettingsBox warn={false}>
              <div className="ua-stack">{pages[id]}</div>
            </SettingsBox>
          </div>
        ),
      )}
      <div className="ua-nav">
        <Button variant="outlined" color="inherit" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("assistant.previous")}</Button>
        <Button variant="contained" disabled={step === STEPS.length - 1 || !reachable(step + 1)} onClick={() => setStep(step + 1)}>{t("assistant.next")}</Button>
      </div>
    </>
  );
}
