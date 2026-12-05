/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Assistant de mise à jour (admin) : 1. source, 2. entrées, 3. notes / événement / maintenance, 4. résumé et enregistrement.
 */

import { Step, StepButton, Stepper, Stack, Button, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import EntriesStep from "./EntriesStep";
import NotesStep from "./NotesStep";
import SourceStep from "./SourceStep";
import SummaryStep from "./SummaryStep";
import { useUpdateSession } from "./use-update-session";

const STEPS = ["source", "entries", "notes", "summary"] as const;

export default function UpdateAssistant({ onOpenSmallTool }: { onOpenSmallTool: (tool: string) => void }) {
  const { t } = useTranslation();
  const api = useUpdateSession();
  const [step, setStep] = useState(0);
  const ready = api.session.view !== null;

  return (
    <Stack spacing={2}>
      <Typography variant="body2">{t("assistant.intro")}</Typography>
      <Stepper nonLinear activeStep={step} alternativeLabel>
        {STEPS.map((id, index) => (
          <Step key={id} completed={ready && index < step}>
            <StepButton disabled={index > 0 && !ready} onClick={() => setStep(index)}>{t(`assistant.steps.${id}`)}</StepButton>
          </Step>
        ))}
      </Stepper>
      {/* Étapes gardées montées : on ne perd pas ce qui est saisi en naviguant. */}
      <div hidden={step !== 0}><SourceStep api={api} /></div>
      {ready && (
        <>
          <div hidden={step !== 1}><EntriesStep api={api} onOpenSmallTool={onOpenSmallTool} /></div>
          <div hidden={step !== 2}><NotesStep api={api} /></div>
          <div hidden={step !== 3}><SummaryStep api={api} /></div>
        </>
      )}
      <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
        <Button disabled={step === 0} onClick={() => setStep(step - 1)}>{t("assistant.previous")}</Button>
        <Button variant="contained" disabled={step === STEPS.length - 1 || !ready} onClick={() => setStep(step + 1)}>{t("assistant.next")}</Button>
      </Stack>
    </Stack>
  );
}
