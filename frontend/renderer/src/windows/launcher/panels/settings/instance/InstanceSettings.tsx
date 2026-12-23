/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Panneau de réglages générique d'une instance (remplace un panneau par jeu) :
 * General, Launcher, Game (réglages décrits par la config render), Mods (affichage
 * joueur), Dev (outils du jeu), Tools (préparation du remote) et Debug (diagnostic admin : un tableau par sous-chemin).
 */

import { Button, Typography } from "@mui/material";
import { Fragment, lazy, Suspense, useEffect, useState } from "react";

import type { InstanceId } from "@shared/types";

import { useTranslation } from "react-i18next";
import { instanceText } from "../../../../../i18n";
import instancesRenderConfig from "../../../../../instances/instances.config";
import { useAction } from "../../../context/action.context";
import { useGames } from "../../../context/games.context";
import { NavButton, NavSettings } from "../component/nav-settings/nav-settings";
import SettingsBox from "../component/settings-box/settings-box";
import SettingsTab from "../component/settings-tab/settings-tab";
import SettingsTitle from "../component/settings-title/settings-title";
import SettingsToolbar from "../component/settings-toolbar/settings-toolbar";
import {
  clampZoom,
  loadZoom,
  saveZoom,
  ZOOM_STEP,
} from "../component/settings-toolbar/zoom";
import ButtonDebug from "../settings-list/global/button-debug";
import ButtonOpenAppData from "../settings-list/global/button-open-appdata";
import ButtonUninstallGlobal from "../settings-list/global/button-uninstall-global";
import GamesRootSetting from "../settings-list/global/games-root-setting";
import CurseForgeKeySetting from "../settings-list/global/curseforge-key-setting";
import NexusKeySetting from "../settings-list/global/nexus-key-setting";
import SelectDownloadLimit from "../settings-list/global/select-download-limit";
import SelectLanguage from "../settings-list/global/select-language";
import SelectLauncherBackgroundType from "../settings-list/global/select-launcher-background-type";
import SelectLauncherTheme from "../settings-list/global/select-launcher-theme";
import ToggleBeta from "../settings-list/global/toggle-beta";
import ToggleDev from "../settings-list/global/toggle-dev";
import ToggleMusic from "../settings-list/global/toggle-music";
import ToggleNotifications from "../settings-list/global/toggle-notifications";
import ToggleOld from "../settings-list/global/toggle-old";
import ToggleRollbackBackups from "../settings-list/global/toggle-rollback-backups";
import Instance_ButtonOpenGame from "../settings-list/instance/instance-button-open-game";
import Instance_ButtonUninstallGame from "../settings-list/instance/instance-button-uninstall-game";
import Instance_CustomSettings, {
  hasCustomSettings,
} from "../settings-list/instance/instance-custom-settings";
import Instance_SelectLauncherBehavior from "../settings-list/instance/instance-select-launcher-behavior";
import type { InstanceSettingValues } from "../settings-list/instance/instance-setting.types";
import Instance_ToggleLaunchSteam from "../settings-list/instance/instance-toggle-launch-steam";
import type { GameSettingsProps } from "../settings.types";
import InstanceChangelogTab from "./InstanceChangelogTab";
import InstanceContributorsTab from "./InstanceContributorsTab";
import InstanceHelpTab from "./InstanceHelpTab";
import InstanceModsTab from "./InstanceModsTab";
import RollbackSection from "./RollbackSection";
import { useInstanceReport } from "./use-instance-report";
import { useRepair } from "./use-repair";

interface Props extends GameSettingsProps {
  instanceId: InstanceId;
}

// Onglets réservés aux admins : chargés à la demande (allège le démarrage du launcher)
const InstanceDebugTab = lazy(() => import("./InstanceDebugTab"));
const InstanceToolsTab = lazy(() => import("./InstanceToolsTab"));

export default function InstanceSettings({
  instanceId,
  returnToHome,
  changeTab,
  activeTab,
  ToggleIsConfirmAdminVisible,
  isAdminActive,
  setIsDevActive,
  isDevActive,
}: Props) {
  const { t } = useTranslation();
  const { actualChannel: channel } = useGames();
  const { busy } = useAction();
  const renderConfig = instancesRenderConfig.find(
    (item) => item.id === instanceId,
  );
  const [values, setValues] = useState<InstanceSettingValues>({});
  const { report, loading, error, reload } = useInstanceReport(
    instanceId,
    channel,
  );
  const repair = useRepair({ id: instanceId, channel, onReload: reload });
  const isSpecialActive = isDevActive || isAdminActive;

  // Zoom des réglages : variable CSS sur le document, enregistré dans les réglages ; Ctrl + molette
  const [zoom, setZoomState] = useState(1);
  useEffect(() => {
    let alive = true;
    void loadZoom().then((value) => alive && setZoomState(value));
    return () => {
      alive = false;
    };
  }, []);
  const setZoom = (next: number) => {
    const value = clampZoom(next);
    setZoomState(value);
    saveZoom(value);
  };
  useEffect(() => {
    document.documentElement.style.setProperty("--settings-zoom", String(zoom));
    return () => {
      document.documentElement.style.removeProperty("--settings-zoom");
    };
  }, [zoom]);
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoomState((current) => {
        const value = clampZoom(
          current + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP),
        );
        saveZoom(value);
        return value;
      });
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);
  const customSettings = renderConfig?.customGamesSettings ?? [];
  // Titre « options avancées » : seulement s'il y a au moins un réglage à montrer à ce niveau d'accès
  const hasAdvancedOptions = (["dev", "special", "admin"] as const).some(
    (level) =>
      ((level === "dev" && isDevActive) ||
        (level === "special" && isSpecialActive) ||
        (level === "admin" && isAdminActive)) &&
      (hasCustomSettings(customSettings, level, "normal") ||
        hasCustomSettings(customSettings, level, "danger")),
  );

  // Les réglages viennent du rapport au premier chargement de chaque instance / canal seulement :
  // ensuite l'état local fait foi (sinon un rechargement en retard écrase le réglage qu'on vient de changer).
  const settingsKey = `${instanceId}@${channel}`;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    // `report` est déjà celui de CETTE instance / ce canal (le hook ne sert jamais le rapport d'une autre)
    if (report && loadedFor !== settingsKey) {
      setValues(report.settings);
      setLoadedFor(settingsKey);
    }
  }, [report, settingsKey, loadedFor]);

  // Onglets d'information : seulement quand le remote publie quelque chose (rien d'affiché pendant le chargement)
  const hasMods = (report?.mods.length ?? 0) > 0;
  const hasContributors = (report?.contributors.length ?? 0) > 0;
  const hasChangelog = Object.keys(report?.changelog ?? {}).length > 0;
  useEffect(() => {
    if (!report) return;
    const empty: Record<string, boolean> = {
      mods: !hasMods,
      contributors: !hasContributors,
      changelog: !hasChangelog,
    };
    if (empty[activeTab]) changeTab("general");
  }, [report, hasMods, hasContributors, hasChangelog, activeTab]);

  // Onglet Debug : rapport remis à jour à chaque ouverture et à la fin d'une action (sans clignotement)
  useEffect(() => {
    if (activeTab === "debug" && !busy) void reload({ silent: true });
  }, [activeTab, busy]);

  // Pendant une action (installation…), on ne reste pas sur les onglets qui modifient le jeu
  useEffect(() => {
    if (busy && ["tools", "debug"].includes(activeTab)) changeTab("general");
  }, [busy]);

  if (!renderConfig) {
    return (
      <SettingsBox
        warn={true}
        text={t("instance.noConfig", { id: instanceId })}
      />
    );
  }

  const settingProps = {
    id: instanceId,
    channel,
    // Tant que les réglages de CETTE installation ne sont pas chargés, on n'affiche pas ceux de la précédente
    values: loadedFor === settingsKey ? values : ({} as InstanceSettingValues),
    onChange: (
      next:
        | InstanceSettingValues
        | ((previous: InstanceSettingValues) => InstanceSettingValues),
    ) => {
      setValues(next);
      void reload({ silent: true }); // une entrée `optional` peut avoir changé d'état
    },
  };

  return (
    <>
      {/* Navs */}
      <NavSettings
        onSave={returnToHome}
        activeTab={activeTab}
        ToggleIsConfirmAdminVisible={ToggleIsConfirmAdminVisible}
        setActiveTab={changeTab}
        ToolBar={
          <SettingsToolbar
            zoom={zoom}
            onZoom={setZoom}
            onRefresh={() => reload({ verify: false })}
            refreshing={loading}
          />
        }
      >
        <NavButton id="general" label="General" active={false} />
        <NavButton id="launcher" label="Launcher" active={false} />
        <NavButton id="game" label="Game" active={false} />
        {hasChangelog && (
          <NavButton id="changelog" label={t("changelog.tab")} active={false} />
        )}
        {hasMods && <NavButton id="mods" label="Mods" active={false} />}
        {hasContributors && (
          <NavButton
            id="contributors"
            label={t("instance.contributorsTab")}
            active={false}
          />
        )}
        <NavButton id="help" label={t("help.tab")} active={false} />
        {isDevActive && <NavButton id="dev" label="Dev" active={false} />}
        {!busy && isAdminActive && (
          <NavButton id="tools" label="Tools" active={false} />
        )}
        {!busy && isDevActive && (
          <NavButton id="debug" label="Debug" active={false} />
        )}
      </NavSettings>

      {/* Tabs */}
      <SettingsTab id="general" activeTab={activeTab}>
        <SettingsTitle
          warn={false}
          scope="game"
          scopeDetail={channel !== "stable" ? channel : undefined}
        >
          General
        </SettingsTitle>
        {(renderConfig.description || renderConfig.descriptionContent) && (
          <SettingsBox warn={false}>
            {renderConfig.description && (
              <ul>
                {renderConfig.description.map((item, index) => (
                  <li key={index}>{instanceText(instanceId, item)}</li>
                ))}
              </ul>
            )}
            {renderConfig.descriptionContent}
          </SettingsBox>
        )}
        <SettingsTitle warn={false} scope="advanced">
          {t("instance.advancedMode")}
        </SettingsTitle>
        <ToggleDev
          devActive={isDevActive}
          setDevActive={setIsDevActive}
          setTab={changeTab}
        />
        {!busy && (
          <>
            <SettingsTitle warn={true} scope="global">
              {t("instance.dangerZone")}
            </SettingsTitle>
            <GamesRootSetting />
            <ButtonUninstallGlobal />
          </>
        )}
      </SettingsTab>

      <SettingsTab id="launcher" activeTab={activeTab}>
        <SettingsTitle warn={false} scope="global">
          Launcher
        </SettingsTitle>
        <ToggleMusic />
        <ToggleNotifications />
        {!busy && <ToggleOld />}
        <SelectDownloadLimit />
        <SelectLanguage />
        <SelectLauncherTheme />
        <SelectLauncherBackgroundType />
        <SettingsTitle warn={false} scope="global">
          {t("settings.betaFeatures.title")}
        </SettingsTitle>
        <NexusKeySetting />
        <CurseForgeKeySetting />
      </SettingsTab>

      <SettingsTab id="game" activeTab={activeTab}>
        <SettingsTitle
          warn={false}
          scope="game"
          scopeDetail={channel !== "stable" ? channel : undefined}
        >
          Game
        </SettingsTitle>
        {error && <Typography color="error">{error}</Typography>}
        {!busy && report && report.summary.modified > 0 && (
          <SettingsBox warn={true} text={t("game.repairText")}>
            <Button
              variant="contained"
              color="warning"
              onClick={() => void repair()}
            >
              {t("debug.repair")}
            </Button>
          </SettingsBox>
        )}
        {!report?.launchOnly && (
          <Instance_ToggleLaunchSteam
            {...settingProps}
            steamAppId={report?.steamAppId}
          />
        )}
        <Instance_SelectLauncherBehavior {...settingProps} />
        {!busy && (
          <Instance_CustomSettings
            {...settingProps}
            settings={customSettings}
            level="normal"
            zone="normal"
          />
        )}

        {/* Titre uniquement avec son contenu : rien à afficher pendant une opération en cours */}
        {!busy && (
          <>
            <SettingsTitle warn={true} scope="game">
              {t("instance.dangerZone")}
            </SettingsTitle>
            {!report?.launchOnly && (
              <Instance_ButtonUninstallGame
                id={instanceId}
                channel={channel}
                onDone={reload}
              />
            )}
            <Instance_CustomSettings
              {...settingProps}
              settings={customSettings}
              level="normal"
              zone="danger"
            />
          </>
        )}

        {/* Options du jeu réservées au dev / admin */}
        {!busy && hasAdvancedOptions && (
          <>
            <SettingsTitle warn={false} scope="advanced">
              {t("instance.advancedGameOptions")}
            </SettingsTitle>
            {(["dev", "special", "admin"] as const).map(
              (level) =>
                ((level === "dev" && isDevActive) ||
                  (level === "special" && isSpecialActive) ||
                  (level === "admin" && isAdminActive)) && (
                  <Fragment key={level}>
                    <Instance_CustomSettings
                      {...settingProps}
                      settings={customSettings}
                      level={level}
                      zone="normal"
                    />
                    <Instance_CustomSettings
                      {...settingProps}
                      settings={customSettings}
                      level={level}
                      zone="danger"
                    />
                  </Fragment>
                ),
            )}
          </>
        )}
      </SettingsTab>

      <SettingsTab id="changelog" activeTab={activeTab}>
        {report && <InstanceChangelogTab report={report} />}
      </SettingsTab>

      <SettingsTab id="mods" activeTab={activeTab} isScrollable={false}>
        {loading && !report && <Typography>{t("common.loading")}</Typography>}
        {report && <InstanceModsTab report={report} />}
      </SettingsTab>

      <SettingsTab id="contributors" activeTab={activeTab} isScrollable={false}>
        {loading && !report && <Typography>{t("common.loading")}</Typography>}
        {report && <InstanceContributorsTab report={report} />}
      </SettingsTab>

      {/* Dev : outils d'administration */}
      <SettingsTab id="dev" activeTab={activeTab}>
        <SettingsTitle warn={true} scope="advanced">
          Dev
        </SettingsTitle>
        <ButtonDebug />
        <ButtonOpenAppData />
        {!busy && <Instance_ButtonOpenGame id={instanceId} channel={channel} />}
        {!busy && <ToggleBeta />}
        {!busy && isAdminActive && <ToggleRollbackBackups />}
        {!busy && isAdminActive && !report?.launchOnly && (
          <RollbackSection
            id={instanceId}
            channel={channel}
            onChanged={reload}
          />
        )}
      </SettingsTab>

      {/* Tools : outils de préparation du remote (hash de dossier, liste de mods) */}
      <SettingsTab id="help" activeTab={activeTab}>
        <InstanceHelpTab />
      </SettingsTab>

      <SettingsTab id="tools" activeTab={activeTab}>
        {activeTab === "tools" && (
          <Suspense fallback={<Typography>{t("common.loading")}</Typography>}>
            <InstanceToolsTab />
          </Suspense>
        )}
      </SettingsTab>

      {/* Debug : diagnostic de l'installation (rapport, tableaux, journal) */}
      <SettingsTab id="debug" activeTab={activeTab}>
        {!report && loading && <Typography>{t("common.loading")}</Typography>}
        {report && activeTab === "debug" && (
          <Suspense fallback={<Typography>{t("common.loading")}</Typography>}>
            <InstanceDebugTab
              report={report}
              debugContent={renderConfig.debugContent}
              loading={loading}
              onReload={reload}
              changeTab={changeTab}
            />
          </Suspense>
        )}
      </SettingsTab>
    </>
  );
}
