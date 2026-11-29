/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Téléchargement DepotDownloader d'une instance : état (étape, pourcentage, QR code, journal), annulation,
 * information préalable (acceptée une fois) et relance de l'installation à la fin.
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { notify } from "@/src/utils/notify";
import type { Channel, DepotInfo, DepotStepName, InstanceId } from "@shared/types";

import { ipcErrorMessage } from "../../../../../../i18n/ipc-error";
import { cleanLines, isAnyQrLine } from "./steam-terminal";

/** État remonté au bouton principal (le popup peut être masqué pendant le téléchargement). */
export interface DepotRunState {
  running: boolean;
  percent: number | null;
  step: DepotStepName | null;
}

/** Lignes gardées à l'écran : assez pour le QR code et l'historique récent. */
const MAX_LINES = 80;
const INFO_KEY = "valkream.depot-info-accepted";

/** Étapes avant le début du téléchargement : rien ne peut avancer seul (outil, QR code à scanner). */
const BEFORE_DOWNLOAD: ReadonlySet<DepotStepName | null> = new Set(["tool-verify", "tool-download", "tool-extract", "login", null]);

const infoAccepted = (): boolean => {
  try {
    return localStorage.getItem(INFO_KEY) === "1";
  } catch {
    return false;
  }
};

interface Options {
  instanceId: InstanceId;
  channel: Channel;
  onDepotState?: (state: DepotRunState) => void;
  /** Le jeu est prêt : relance l'installation. */
  onRetry: () => void;
}

export function useDepotRun({ instanceId, channel, onDepotState, onRetry }: Options) {
  const { t } = useTranslation();
  const [running, setRunning] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [percent, setPercent] = useState<number | null>(null);
  const [step, setStep] = useState<DepotStepName | null>(null);
  const [qrLines, setQrLines] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<DepotInfo | null>(null);
  const qrRun = useRef<string[]>([]);
  const mounted = useRef(true);
  // Dernier `onRetry` : appelé même si le popup a été démonté entre-temps (la suite de l'installation ne doit pas se perdre)
  const retryRef = useRef(onRetry);
  retryRef.current = onRetry;
  const runningRef = useRef(false);
  runningRef.current = running;
  // Fermeture voulue avant la fin du QR code : l'arrêt du téléchargement n'est pas une erreur à afficher
  const closedByUser = useRef(false);
  const target = useRef({ instanceId, channel });
  target.current = { instanceId, channel };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.electron_API.removeDepotOutputListeners();
      // Popup détruit pendant un téléchargement : plus personne ne le suit, il est arrêté (pas de processus orphelin)
      if (runningRef.current) void window.electron_API.cancelDepotDownload(target.current.instanceId, target.current.channel);
    };
  }, []);

  // Le bouton principal affiche la progression quand le popup est masqué
  useEffect(() => {
    onDepotState?.({ running, percent, step });
  }, [running, percent, step]);

  const start = async () => {
    setError(null);
    setLines([]);
    setPercent(null);
    setStep(null);
    setQrLines([]);
    qrRun.current = [];
    setRunning(true);

    window.electron_API.onDepotOutput((data) => {
      if (data.id !== instanceId || data.channel !== channel || !mounted.current) return;
      if (data.line !== undefined) {
        for (const line of cleanLines(data.line)) {
          if (isAnyQrLine(line)) {
            qrRun.current = [...qrRun.current, line];
            setQrLines(qrRun.current);
          } else {
            qrRun.current = [];
            setLines((previous) => [...previous, line].slice(-MAX_LINES));
          }
        }
      }
      if (data.step !== undefined) {
        setStep(data.step);
        if (data.step === "login") notify(t("notify.actionTitle"), t("notify.qrAction"));
        else setQrLines([]);
        setPercent(null);
      }
      if (data.percent !== undefined) setPercent(data.percent);
    });

    try {
      await window.electron_API.depotDownloadInstance(instanceId, channel);
      notify(t("notify.doneTitle"), t("notify.depotDone"));
      retryRef.current();
    } catch (err) {
      if (closedByUser.current) {
        closedByUser.current = false; // arrêt voulu : rien à signaler
      } else {
        const message = ipcErrorMessage(err);
        if (mounted.current) setError(message);
        notify(t("notify.errorTitle"), message);
      }
    } finally {
      window.electron_API.removeDepotOutputListeners();
      if (mounted.current) setRunning(false);
    }
  };

  /** Premier lancement : l'information sur DepotDownloader est montrée une fois. */
  const ask = async () => {
    if (infoAccepted()) return start();
    try {
      setInfo(await window.electron_API.getDepotInfo(instanceId, channel));
    } catch (err) {
      setError(ipcErrorMessage(err));
    }
  };

  const acceptInfo = () => {
    try {
      localStorage.setItem(INFO_KEY, "1");
    } catch {
      /* stockage indisponible : l'écran sera réaffiché */
    }
    setInfo(null);
    void start();
  };

  const cancel = () => window.electron_API.cancelDepotDownload(instanceId, channel);

  // Avant la fin de la connexion, fermer le popup arrête le téléchargement ; ensuite il est seulement masqué.
  const beforeDownload = BEFORE_DOWNLOAD.has(step);
  const stopIfBeforeDownload = () => {
    if (running && beforeDownload) {
      closedByUser.current = true;
      void cancel();
    }
  };

  return {
    running, lines, percent, step, qrLines, error, info, beforeDownload,
    setError, dismissInfo: () => setInfo(null), ask, acceptInfo, cancel, stopIfBeforeDownload,
  };
}
