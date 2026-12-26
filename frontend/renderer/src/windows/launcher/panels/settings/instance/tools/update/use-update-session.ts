/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * État de l'assistant de mise à jour : latest en cours d'édition, fichiers à écrire, textes liés (notes, événement,
 * maintenance). Toute modification du YAML passe par le main (`toolsLatestEdit`) : l'interface ne l'écrit jamais.
 */

import { useCallback, useMemo, useState } from "react";
import type { BumpPart, Channel, EditOp, LatestView, OutputFile, RemoteGameFiles, RemoteTextFile } from "@shared/types";
import { createIndexValue, writeIndexValue } from "./index-edit";
import { isEmptyDiff, type ModDiff } from "./prechangelog";

import { fail } from "../tool-helpers";

export interface LinkedText {
  /** Lien d'origine sur le serveur ; absent quand la donnée est écrite dans l'index (non modifiable ici). */
  link?: string;
  original: string;
  text: string;
}

export type LinkedKey = "event" | "maintenance" | "changelog" | "contributors" | "mods";

export interface UpdateSession {
  gameId: string;
  channel: Channel;
  /** Canal où le latest sera publié (différent de `channel` pour passer une beta en stable). */
  target: Channel;
  original: string;
  text: string;
  /** Niveau de montée choisi avant l'édition, appliqué au résumé après les modifications. */
  bumpPart: BumpPart;
  view: LatestView | null;
  /** Vue du latest tel que chargé (référence pour le pré-changelog). */
  baseView: LatestView | null;
  /** Changements de mods par entrée modpack (`tier|entry`), publiés par l'étape Mods. */
  modDiffs: Record<string, ModDiff>;
  remote: RemoteGameFiles | null;
  event: LinkedText | null;
  maintenance: LinkedText | null;
  changelog: LinkedText | null;
  contributors: LinkedText | null;
  mods: LinkedText | null;
  /** Index du jeu : les valeurs sans lien (« en ligne ») y sont écrites. */
  index: LinkedText | null;
  /** Fichiers à écrire en plus des textes (zip, manifestes, dossiers), par chemin. */
  extra: Record<string, OutputFile & { label: string }>;
}

const EMPTY: UpdateSession = {
  gameId: "",
  channel: "stable",
  target: "stable",
  original: "",
  text: "",
  bumpPart: "patch",
  view: null,
  baseView: null,
  modDiffs: {},
  remote: null,
  event: null,
  maintenance: null,
  changelog: null,
  contributors: null,
  mods: null,
  index: null,
  extra: {},
};

const linked = (file: RemoteTextFile | undefined): LinkedText | null => (file ? { link: file.link, original: file.text, text: file.text } : null);

/** `/games/x/latest.yml` → `games/x/latest.yml` (chemin dans l'arborescence du serveur). */
export const treePath = (link: string): string => link.replace(/^\/+/, "");

/** Lien par défaut du latest d'un canal quand l'index ne le donne pas. */
export const defaultLatestLink = (gameId: string, channel: Channel): string => `/games/${gameId}/${channel === "stable" ? "latest.yml" : `latest.${channel}.yml`}`;

export const useUpdateSession = () => {
  const [session, setSession] = useState<UpdateSession>(EMPTY);
  const [busy, setBusy] = useState(false);

  const patch = useCallback((next: Partial<UpdateSession>) => setSession((current) => ({ ...current, ...next })), []);

  /** Applique des opérations sur le latest courant. Retourne `false` en cas d'erreur (déjà affichée). */
  const apply = useCallback(
    async (ops: EditOp[]): Promise<boolean> => {
      setBusy(true);
      try {
        const result = await window.electron_API.toolsLatestEdit({ original: session.original, text: session.text, ops });
        setSession((current) => ({ ...current, text: result.text, view: result.view }));
        return true;
      } catch (error) {
        fail(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [session.original, session.text],
  );

  /** Charge un latest (en ligne, fichier ou texte collé) : c'est la référence de comparaison. */
  const load = useCallback(
    async (text: string, remote: RemoteGameFiles | null, gameId: string, channel: Channel) => {
      setBusy(true);
      try {
        const result = await window.electron_API.toolsLatestEdit({ original: text, text, ops: [] });
        setSession((current) => ({
          ...EMPTY,
          gameId,
          channel,
          target: channel,
          original: text,
          text: result.text,
          view: result.view,
          baseView: result.view,
          remote,
          event: linked(remote?.event),
          maintenance: linked(remote?.maintenance),
          changelog: linked(remote?.changelog),
          contributors: linked(remote?.contributors),
          mods: linked(remote?.mods),
          // Un index déjà modifié à l'étape Index du même jeu n'est pas écrasé par la version en ligne
          index: current.gameId === gameId && current.index ? current.index : linked(remote?.index) && { ...linked(remote?.index)!, link: remote!.indexLink },
        }));
        return true;
      } catch (error) {
        fail(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  /** Choisit le jeu : seul son index est chargé (étape Index) ; le latest vient ensuite (étape Source). */
  const selectGame = useCallback((gameId: string, remote: RemoteGameFiles) => {
    const index = linked(remote.index);
    setSession({ ...EMPTY, gameId, remote, index: index && { ...index, link: remote.indexLink } });
  }, []);

  /** Un fichier lié est modifié tel quel ; une valeur « en ligne » est réécrite dans l'index (valeur du canal courant). */
  const setLinkedText = useCallback((key: LinkedKey, text: string) => {
    setSession((current) => {
      const file = current[key];
      if (!file) return current;
      if (file.link || !current.index) return { ...current, [key]: { ...file, text } };
      const index = writeIndexValue(current.index.text, key, current.channel, text);
      return index === null ? current : { ...current, [key]: { ...file, text }, index: { ...current.index, text: index } };
    });
  }, []);

  /** Crée dans l'index une valeur qui n'y existe pas encore (notes, mods…). */
  const createInline = useCallback((key: LinkedKey, text: string) => {
    setSession((current) => {
      if (!current.index || current[key]) return current;
      const index = createIndexValue(current.index.text, key, text);
      return index === null ? current : { ...current, [key]: { original: "", text }, index: { ...current.index, text: index } };
    });
  }, []);

  /** Remplace le texte de l'index (canal ajouté, valeur découpée…). */
  const setIndexText = useCallback((text: string) => {
    setSession((current) => (current.index ? { ...current, index: { ...current.index, text } } : current));
  }, []);

  const addExtra = useCallback((file: OutputFile, label: string) => {
    setSession((current) => ({ ...current, extra: { ...current.extra, [file.path]: { ...file, label } } }));
  }, []);

  const removeExtra = useCallback((path: string) => {
    setSession((current) => {
      const { [path]: _removed, ...rest } = current.extra;
      return { ...current, extra: rest };
    });
  }, []);

  const setModDiff = useCallback((key: string, diff: ModDiff | null) => {
    setSession((current) => {
      const { [key]: _old, ...rest } = current.modDiffs;
      return { ...current, modDiffs: diff && !isEmptyDiff(diff) ? { ...rest, [key]: diff } : rest };
    });
  }, []);

  const reset = useCallback(() => setSession(EMPTY), []);

  const targetLink = useMemo(
    () => session.remote?.channels[session.target] ?? defaultLatestLink(session.gameId, session.target),
    [session.remote, session.target, session.gameId],
  );

  return { session, busy, patch, apply, load, selectGame, setLinkedText, createInline, setIndexText, addExtra, removeExtra, setModDiff, reset, targetLink };
};

export type UpdateApi = ReturnType<typeof useUpdateSession>;
