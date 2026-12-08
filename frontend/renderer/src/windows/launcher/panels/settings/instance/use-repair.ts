/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Réparation d'une installation : synchronisation qui retélécharge aussi les fichiers modifiés ou manquants,
 * puis nouvelle vérification. Partagée par l'onglet Debug et l'alerte de l'onglet Jeu.
 */

import { enqueueSnackbar } from "notistack";
import { useTranslation } from "react-i18next";
import type { Channel, InstanceId } from "@shared/types";

import { useAction } from "../../../context/action.context";

interface Options {
  id: InstanceId;
  channel: Channel;
  onReload: (options?: { verify?: boolean; silent?: boolean }) => void | Promise<void>;
  /** Appelé une fois la réparation terminée (ex : aller sur l'onglet Debug). */
  onDone?: () => void;
}

export function useRepair({ id, channel, onReload, onDone }: Options): () => Promise<unknown> {
  const { t } = useTranslation();
  const { runAction } = useAction();

  return () =>
    runAction(async () => {
      try {
        const result = await window.electron_API.syncInstance(id, channel, { repair: true });
        if (result.failed.length > 0) {
          const failed = result.failed.map((item) => `${item.name} (${item.error})`).join(", ");
          enqueueSnackbar(t("debug.repairIncomplete", { failed }), { variant: "error" });
        } else {
          enqueueSnackbar(t("debug.repaired"), { variant: "success" });
        }
      } catch (error) {
        console.error(error);
        enqueueSnackbar(t("debug.repairFailed"), { variant: "error" });
      } finally {
        await onReload({ verify: true });
        onDone?.();
      }
    }, "repair-instance");
}
