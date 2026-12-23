/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Bouton principal de l'accueil, identique pour tous les jeux : installer,
 * réinstaller, mettre à jour ou jouer selon le statut de l'instance active.
 */

import { enqueueSnackbar } from "notistack";
import React, { useEffect, useRef, useState } from "react";

import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SportsEsportsIcon from "@mui/icons-material/SportsEsports";
import StopIcon from "@mui/icons-material/Stop";
import { Box, ButtonBase, IconButton, Stack, Tooltip } from "@mui/material";
import type { InstanceSyncProgress, SteamSourceIssue } from "@shared/types";

import NexusKeyDialog from "../../../../component/nexus-key/nexus-key-dialog";
import CurseForgeKeyDialog from "../../../../component/curseforge-key/curseforge-key-dialog";
import Popup from "../../../../component/popup/popup";

import { instanceText } from "@/src/i18n";
import { formatBytes } from "@/src/i18n/format-bytes";
import { describeError, notify, shortNotice } from "@/src/utils/notify";
import { useTranslation } from "react-i18next";
import { useAction } from "../../../../context/action.context";
import { useBackground } from "../../../../context/background.context";
import { useGames } from "../../../../context/games.context";
import { useInfos } from "../../../../context/infos.context";
import type { InstanceButtonAction } from "./instance-button.types";
import ChangelogDialog from "../../../../component/changelog/changelog-dialog";
import { useChangelog } from "../../../../component/changelog/use-changelog";
import { seenKey } from "../../../../../../instances/changelog";
import SteamSourceDialog, { type DepotRunState } from "./steam-source-dialog";

/** 75 s → "1:15", 3725 s → "1:02:05". */
const formatElapsed = (ms: number): string => {
  const total = Math.floor(ms / 1000);
  const [h, m, sec] = [
    Math.floor(total / 3600),
    Math.floor((total % 3600) / 60),
    total % 60,
  ];
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
};

const LOADING_ACTION: InstanceButtonAction = {
  text: "…",
  playIcon: false,
  onClick: () => {},
};

export default function InstanceButton() {
  const { t, i18n } = useTranslation();
  const { actionLoading, runAction } = useAction();
  const { pause, play } = useBackground();
  const {
    actualInstanceId,
    actualInstance,
    actualChannel,
    gamesRootMove,
    refreshChannel,
  } = useGames();
  const { installationStatut, maintenance, maintenanceStatus } = useInfos();

  const { setKeepAlive, setSwitchLock } = useAction();
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  // Jeu affiché (suivi dans une ref : les rafraîchissements d'une synchronisation tournent dans des fermetures anciennes)
  const shownRef = useRef({ id: actualInstanceId, channel: actualChannel });
  shownRef.current = { id: actualInstanceId, channel: actualChannel };
  // Jeu en cours de synchronisation : le bouton n'affiche sa progression que pour lui
  const syncTarget = useRef<{ id: string; channel: string } | null>(null);
  // Jeu pour lequel le popup Steam a été ouvert : les rappels du bouton ne concernent que lui
  const issueTarget = useRef<{ id: string; channel: string } | null>(null);
  const isIssueShown = () =>
    issueTarget.current === null ||
    (issueTarget.current.id === shownRef.current.id && issueTarget.current.channel === shownRef.current.channel);
  const isSyncTargetShown = () =>
    syncTarget.current !== null &&
    syncTarget.current.id === shownRef.current.id &&
    syncTarget.current.channel === shownRef.current.channel;
  // `t` toujours à jour : les rafraîchissements du bouton pendant une action (horloge, progression) tournent dans
  // des fermetures anciennes, qui garderaient sinon la langue d'origine après un changement de langue.
  const tRef = useRef(t);
  tRef.current = t;
  const [action, setAction] = useState<InstanceButtonAction>(LOADING_ACTION);
  const [syncing, setSyncing] = useState(false);
  // Jeu Steam absent / autre version : solutions proposées au joueur
  const [steamIssue, setSteamIssue] = useState<SteamSourceIssue | null>(null);
  // Popup Steam masquable : le téléchargement DepotDownloader continue, le bouton principal le rouvre
  const [steamOpen, setSteamOpen] = useState(false);
  // Échecs d'installation autres que Steam : détaillés dans un popup (jamais sur le bouton)
  const [syncErrors, setSyncErrors] = useState<string[]>([]);
  const [nexusKey, setNexusKey] = useState<"missing" | "invalid" | null>(null);
  const [curseforgeKey, setCurseforgeKey] = useState<"missing" | "invalid" | null>(null);
  const [depotState, setDepotState] = useState<DepotRunState>({
    running: false,
    percent: null,
    step: null,
  });

  // Dernier état de progression + horloge locale : le temps écoulé avance chaque seconde,
  // même quand aucune progression n'arrive (extraction, vérification…).
  const syncStartedAt = useRef(0);
  const lastProgress = useRef<{
    text: string;
    progress?: InstanceSyncProgress;
  }>({ text: "" });

  // « Jouer » ou « Jouer à la vX » selon la version connue
  const playLabel = (version?: string | null) =>
    version ? t("button.playVersion", { version }) : t("button.play");

  const render = () => {
    if (!isSyncTargetShown()) return; // un autre jeu est affiché : son bouton garde son propre état
    const t = tRef.current;
    // `text` est une CLÉ de traduction (traduite ici, dans la langue courante)
    const { text: actionKey, progress } = lastProgress.current;
    const actionName = actionKey ? (t as unknown as (k: string) => string)(actionKey) : "";
    // Message traduit ICI (pas dans le main) : un changement de langue en cours de synchronisation
    // est pris en compte au prochain rafraîchissement (chaque seconde au plus).
    const rank =
      progress && progress.total > 0
        ? ` (${progress.index}/${progress.total})`
        : "";
    const translateProgress = (key: string, vars?: object): string => {
      const translate = t as unknown as (
        k: string,
        options?: Record<string, unknown>,
      ) => string;

      return translate(key, vars as Record<string, unknown> | undefined);
    };

    // Une erreur est détaillée dans un popup / une notification, jamais en entier sur le bouton
    const shortText = (value: string): string =>
      value.length > 60 ? `${value.slice(0, 57)}…` : value;
    const text = progress?.step === "error"
      ? shortText(actionName)
      : progress
      ? `${progress.messageKey ? translateProgress(progress.messageKey, progress.messageVars) : (progress.message ?? actionName)}${rank}`
      : actionName;
    const transfer = progress?.transfer;
    const elapsed = `⏱ ${formatElapsed(Date.now() - syncStartedAt.current)}`;
    // Progression globale : pourcentage, cumul d'octets (total connu seulement pour un fichier unique)
    const hasTransfer = transfer && (transfer.percent > 0 || transfer.processedBytes > 0);
    const details = hasTransfer
      ? `\n ${t("button.speed", { percent: transfer.percent, done: formatBytes(transfer.processedBytes), total: transfer.totalBytes > 0 ? `/${transfer.approximate ? "~" : ""}${formatBytes(transfer.totalBytes)}` : "", speed: formatBytes(transfer.speed) })} · ${elapsed}`
      : `\n ${elapsed}`;
    setAction({
      text: `${text}${details}`,
      playIcon: false,
      onClick: () => {},
    });
  };

  const callback = (actionKey: string, progress?: InstanceSyncProgress) => {
    lastProgress.current = { text: actionKey, progress };
    render();
  };

  const error = (actionName: string, err: unknown) => {
    console.error(actionName, err);
    enqueueSnackbar(t("button.errorDuring", { action: actionName }), {
      variant: "error",
    });
  };

  // Notes de version (index du jeu) : affichées une seule fois par version, après une installation ou une mise à jour réussie
  const loadChangelog = useChangelog();
  const [changelog, setChangelog] = useState<{ markdown: string; version: string } | null>(null);
  const showChangelog = async () => {
    try {
      const report = await window.electron_API.getInstanceReport(actualInstanceId, actualChannel);
      const version = report.releaseVersion ?? "";
      if (!report.changelog[version]) return;
      const key = seenKey(actualInstanceId, actualChannel);
      if (localStorage.getItem(key) === version) return;
      // Pas de notes pour cette version : rien à montrer
      const markdown = await loadChangelog(report.changelog[version]);
      if (!markdown) return;
      localStorage.setItem(key, version);
      setChangelog({ markdown, version });
    } catch {
      // Notes illisibles ou stockage indisponible : sans conséquence, on n'affiche rien
    }
  };

  // Installation, réinstallation et mise à jour : une même synchronisation
  const sync = async (actionKey: string, doneKey: string) => {
    const translate = t as unknown as (k: string) => string;
    const actionName = translate(actionKey);
    const doneText = translate(doneKey);
    const cleanup = () => window.electron_API.removeInstanceProgressListeners();

    let clock: ReturnType<typeof setInterval> | undefined;
    try {
      syncTarget.current = { id: actualInstanceId, channel: actualChannel };
      setSyncing(true);
      setSyncErrors([]); // les erreurs de la tentative précédente ne restent pas affichées
      syncStartedAt.current = Date.now();
      lastProgress.current = { text: actionKey };
      render();
      clock = setInterval(render, 1000);
      window.electron_API.onInstanceProgress((progress) => {
        if (
          progress.id !== actualInstanceId ||
          progress.channel !== actualChannel
        )
          return;
        callback(actionKey, progress);
      });

      const result = await window.electron_API.syncInstance(
        actualInstanceId,
        actualChannel,
      );
      if (result.cancelled) {
        enqueueSnackbar(t("button.cancelled"), { variant: "info" });
        notify(t("notify.doneTitle"), t("notify.cancelled"));
      } else if (result.failed.some((item) => item.steamIssue)) {
        issueTarget.current = { id: actualInstanceId, channel: actualChannel };
        setSteamIssue(
          result.failed.find((item) => item.steamIssue)?.steamIssue ?? null,
        );
        setSteamOpen(true);
        notify(t("notify.actionTitle"), t("notify.steamAction"));
      } else if (result.failed.some((item) => item.nexusKey)) {
        // Clé Nexus absente ou refusée : popup de saisie avec tutoriel, l'installation reprend ensuite
        setNexusKey(result.failed.find((item) => item.nexusKey)?.nexusKey ?? "missing");
        notify(t("notify.actionTitle"), t("settings.nexusKey.notify"));
      } else if (result.failed.some((item) => item.curseforgeKey)) {
        setCurseforgeKey(result.failed.find((item) => item.curseforgeKey)?.curseforgeKey ?? "missing");
        notify(t("notify.actionTitle"), t("settings.curseforgeKey.notify"));
      } else if (result.failed.length > 0) {
        error(actionName, result.failed.map((item) => item.name).join(", "));
        // Erreur parlante : première entrée en échec avec sa cause (les autres sont dans le popup)
        const first = result.failed[0];
        const more = result.failed.length > 1 ? ` (+${result.failed.length - 1})` : "";
        notify(t("notify.errorTitle"), shortNotice(`${first.name} : ${first.error}${more}`));
        setSyncErrors(result.failed.map((item) => `${item.name} : ${item.error}`));
      } else {
        enqueueSnackbar(doneText, { variant: "success" });
        notify(t("notify.doneTitle"), doneText);
        void showChangelog();
      }
    } catch (err) {
      error(actionName, err);
      notify(t("notify.errorTitle"), shortNotice(describeError(err)));
    } finally {
      clearInterval(clock);
      cleanup();
      syncTarget.current = null;
      setSyncing(false);
      // Le bouton quitte tout de suite l'affichage de la progression, puis statut et infos sont relus
      if (isSyncTargetShownAt(actualInstanceId, actualChannel)) setAction(LOADING_ACTION);
      void refreshChannel();
    }
  };

  const isSyncTargetShownAt = (id: string, channel: string) =>
    shownRef.current.id === id && shownRef.current.channel === channel;

  // Pause / reprise manuelle des téléchargements (levée automatiquement à la fin de la synchronisation)
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!syncing) setPaused(false);
  }, [syncing]);
  const togglePause = async () => {
    try {
      setPaused(await window.electron_API.setTransfersPaused(!paused));
    } catch (error) {
      console.error("Pause impossible :", error);
    }
  };

  const cancel = () =>
    window.electron_API.cancelInstanceSync(actualInstanceId, actualChannel);

  const handleInstall = () =>
    runAction(
      () => sync("button.installing", "button.installDone"),
      `${actualInstanceId}-install`,
    );

  const handleUpdate = () =>
    runAction(
      () => sync("button.updating", "button.updateDone"),
      `${actualInstanceId}-update`,
    );

  const start = async () => {
    let paused = false;
    try {
      // Musique et vidéo du fond coupées pendant que le jeu tourne, quel que soit le comportement du launcher
      // (masqué, ouvert ou fermé) ; reprises à la fin du jeu.
      paused = true;
      pause();
      await window.electron_API.launchInstance(actualInstanceId, actualChannel);
    } catch (err) {
      console.error("Erreur lors du démarrage du jeu :", err);
      const detail = describeError(err);
      enqueueSnackbar(`${t("button.launchError")} ${detail}`.trim(), {
        variant: "error",
      });
      notify(t("notify.launchTitle"), shortNotice(detail || t("button.launchError")));
    } finally {
      if (paused) play();
    }
  };
  const handleStart = () => runAction(start, `${actualInstanceId}-start`);

  // Espace = action du bouton (installer / mettre à jour / jouer), Entrée = Jouer, seulement quand le bouton propose de jouer, sans popup ouvert ni champ / bouton ciblé
  // (Entrée sur un bouton le clique déjà). `action` est relu à chaque rendu via la référence.
  const actionRef = useRef(action);
  actionRef.current = action;
  const syncingRef = useRef(syncing);
  syncingRef.current = syncing;
  const loadingRef = useRef(actionLoading);
  loadingRef.current = actionLoading;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isSpace = event.key === " ";
      if ((event.key !== "Enter" && !isSpace) || event.defaultPrevented || event.repeat) return;
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
      if (document.querySelector('[role="dialog"]')) return;
      // Espace : lance l'action proposée (installer, mettre à jour, jouer) ; Entrée : seulement Jouer
      if ((!isSpace && !actionRef.current.playIcon) || loadingRef.current || syncingRef.current) return;
      event.preventDefault();
      actionRef.current.onClick();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // Réglages « danger » activés (ex : mods admin) : rappelés sur le bouton Jouer
  const dangerWarnings = (activeSettings: string[]) =>
    (actualInstance.customGamesSettings ?? [])
      .filter(
        (setting) =>
          (setting.category?.zone ?? "normal") === "danger" &&
          activeSettings.includes(setting.settingsName),
      )
      .map((setting) =>
        t("button.dangerActive", {
          label: instanceText(actualInstanceId, setting.label),
        }),
      )
      .join("");

  useEffect(() => {
    const run = async () => {
      try {
        // Une synchronisation du jeu affiché pilote le bouton elle-même (progression) ; un autre jeu garde son état normal
        if (actionLoading && isSyncTargetShown()) return;

        // Déplacement du dossier des jeux : ni lancement ni installation tant qu'il n'est pas terminé
        if (gamesRootMove.active) {
          const percent =
            gamesRootMove.total > 0
              ? Math.floor((gamesRootMove.done / gamesRootMove.total) * 100)
              : 0;
          return setAction({
            text: t("button.moving", { percent }),
            playIcon: false,
            onClick: () => {},
          });
        }

        // Téléchargement DepotDownloader en cours (popup masqué) : un clic le rouvre
        if (depotState.running && isIssueShown()) {
          return setAction({
            text: t("steam.depotRunning", {
              percent:
                depotState.percent === null
                  ? "…"
                  : `${depotState.percent.toFixed(1)} %`,
            }),
            playIcon: false,
            onClick: () => setSteamOpen(true),
          });
        }

        // Jeu Steam à fournir (popup fermé) : un clic le rouvre
        if (steamIssue !== null && !steamOpen && isIssueShown()) {
          return setAction({
            text: t("steam.reopen"),
            playIcon: false,
            onClick: () => setSteamOpen(true),
          });
        }

        // Cas 0 : En cours de chargement
        if (!installationStatut || maintenance === null)
          return setAction(LOADING_ACTION);

        const {
          isInstalled,
          isUpToDate,
          isMajorUpdate,
          isServerReachable,
          isInternetConnected,
          gameVersion,
          activeOptionalSettings,
          canPlay,
        } = installationStatut;

        const isConnected = isInternetConnected && isServerReachable;

        // Cas 1 : Pas installé et pas de connexion internet
        if (!isInstalled && !isConnected)
          return setAction({
            text: t("button.cannotInstall", {
              what: isInternetConnected
                ? t("button.toServer")
                : t("button.toInternet"),
            }),
            playIcon: false,
            onClick: () => {},
          });

        // Cas 2 : Pas installé et internet OK
        if (!isInstalled && isConnected)
          return setAction({
            text: t("button.install"),
            playIcon: false,
            onClick: () => setIsWelcomeOpen(true),
          });

        // Maintenance en cours : on peut installer / mettre à jour / réparer, pas lancer le jeu
        const launchBlocked = maintenanceStatus === "active";
        if (isInstalled && launchBlocked && (isUpToDate || !isConnected)) {
          return setAction({ text: t("button.inMaintenance"), playIcon: false, onClick: () => {} });
        }

        // Cas 3 : Installé, pas internet
        if (isInstalled && !isConnected)
          return setAction(
            canPlay
              ? {
                  text: t("button.playOffline", {
                    play: playLabel(gameVersion),
                    what: isInternetConnected
                      ? t("button.toServer")
                      : t("button.toInternet"),
                  }),
                  playIcon: true,
                  onClick: handleStart,
                }
              : {
                  text: t("button.incomplete"),
                  playIcon: false,
                  onClick: () => {},
                },
          );

        // Cas 4 : Installé, internet, pas à jour (majeur)
        if (isInstalled && isConnected && !isUpToDate && isMajorUpdate)
          return setAction({
            text: t("button.reinstall"),
            playIcon: false,
            onClick: handleInstall,
          });

        // Cas 5 : Installé, internet, pas à jour (mineur)
        if (isInstalled && isConnected && !isUpToDate && !isMajorUpdate)
          return setAction({
            text: t("button.update"),
            playIcon: false,
            onClick: handleUpdate,
          });

        // Cas 6 : Installé, internet, à jour
        if (isInstalled && isConnected && isUpToDate)
          return setAction({
            text: `${playLabel(gameVersion)}${dangerWarnings(activeOptionalSettings)}`,
            playIcon: true,
            onClick: handleStart,
          });

        // Cas par défaut
        return setAction({
          text: t("button.unknown"),
          playIcon: false,
          onClick: () => {},
        });
      } catch (err) {
        console.error(err);
        enqueueSnackbar(t("button.checkErrorToast"), {
          variant: "error",
        });
        return setAction({
          text: t("button.checkError"),
          playIcon: false,
          onClick: () => {},
        });
      }
    };

    run();
  }, [
    installationStatut,
    maintenance,
    maintenanceStatus,
    actualInstanceId,
    actualChannel,
    i18n.language,
    gamesRootMove.active,
    gamesRootMove.done,
    depotState.running,
    depotState.percent,
    steamIssue,
    steamOpen,
    actionLoading,
  ]);

  // Popups et téléchargement de fond : l'accueil reste monté (changer de thème / ouvrir les réglages ne les ferme pas)
  const hasOpenDialog =
    isWelcomeOpen || syncErrors.length > 0 || nexusKey !== null || curseforgeKey !== null || steamIssue !== null || depotState.running;
  useEffect(() => {
    setKeepAlive("instance-button", hasOpenDialog);
    return () => setKeepAlive("instance-button", false);
  }, [hasOpenDialog, setKeepAlive]);

  // Téléchargement Steam (DepotDownloader) en cours : on ne change pas de jeu tant qu'il n'est pas terminé ou annulé
  useEffect(() => {
    setSwitchLock("steam-depot", depotState.running);
    return () => setSwitchLock("steam-depot", false);
  }, [depotState.running, setSwitchLock]);

  return (
    <>
      <Popup
        open={isWelcomeOpen}
        onClose={() => setIsWelcomeOpen(false)}
        onConfirm={[
          () => {
            setIsWelcomeOpen(false);
            handleInstall();
          },
        ]}
        type="welcome"
        title={t("button.welcome")}
        message={actualInstance.welcomeContent}
      />
      <Popup
        open={syncErrors.length > 0}
        onClose={() => setSyncErrors([])}
        type="error"
        title={t("button.errorTitle")}
        message={
          <Box component="ul" sx={{ textAlign: "left", m: 0, pl: 2.5, maxHeight: "50vh", overflowY: "auto" }}>
            {syncErrors.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </Box>
        }
      />
      <NexusKeyDialog
        open={nexusKey !== null}
        reason={nexusKey}
        onClose={() => setNexusKey(null)}
        onSaved={() => {
          setNexusKey(null);
          handleInstall();
        }}
      />
      <CurseForgeKeyDialog
        open={curseforgeKey !== null}
        reason={curseforgeKey}
        onClose={() => setCurseforgeKey(null)}
        onSaved={(key) => {
          if (!key) return;
          setCurseforgeKey(null);
          handleInstall();
        }}
      />
      <ChangelogDialog markdown={changelog?.markdown ?? null} version={changelog?.version} onClose={() => setChangelog(null)} />
      <SteamSourceDialog
        issue={steamIssue}
        open={steamOpen}
        onDepotState={setDepotState}
        instanceId={actualInstanceId}
        channel={actualChannel}
        onClose={() => setSteamOpen(false)}
        onRetry={() => {
          // Source prête (ou nouvelle tentative) : popup fermé, l'installation continue sur le bouton
          setSteamIssue(null);
          setSteamOpen(false);
          handleInstall();
        }}
      />
      <ButtonBase
        onClick={action.onClick}
        className="play-btn"
        disabled={actionLoading}
        disableRipple={actionLoading}
      >
        <Stack direction={"row"} spacing={1} sx={{ alignItems: "center" }}>
          {action.playIcon && (
            <SportsEsportsIcon fontSize="large" className="icon-play" />
          )}
          {action.text.split("\n").map((line, index) => (
            <React.Fragment key={index}>
              {line}
              {index < action.text.split("\n").length - 1 && <br />}
            </React.Fragment>
          ))}
        </Stack>
      </ButtonBase>

      {syncing && (
        <Stack direction="column" spacing={0.5}>
          <Tooltip title={paused ? t("common.resume") : t("common.pause")}>
            <IconButton
              onClick={togglePause}
              aria-label={paused ? t("common.resume") : t("common.pause")}
              sx={{ color: "var(--color)", border: "2px solid var(--color)", background: "var(--background)", width: 44, height: 44 }}
            >
              {paused ? <PlayArrowIcon /> : <PauseIcon />}
            </IconButton>
          </Tooltip>
          <Tooltip title={t("common.cancel")}>
            <IconButton
              onClick={cancel}
              aria-label={t("common.cancel")}
              sx={{ color: "#fff", background: "#c62828", width: 44, height: 44, "&:hover": { background: "#b71c1c" } }}
            >
              <StopIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      )}
    </>
  );
}
