/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Texte du popup Steam : un message simple (`main`) et « Plus de détails » (`details`), construit dans l'interface à partir des clés `steam.guide.*` :
 * un changement de langue s'applique tout de suite (le main n'envoie plus que des données).
 */

import type { SteamGuideData, SteamSourceIssue } from "@shared/types";

type Translate = (key: string, vars?: Record<string, unknown>) => string;

type GuideIssue = Pick<SteamSourceIssue, "issue" | "depotAvailable" | "depotOnly" | "guideData">;

/** Autres solutions sans QR code : installer la bonne version dans Steam, ou indiquer un dossier. */
const othersSection = (t: Translate, issue: GuideIssue): string[] => {
  const data = issue.guideData;
  const missing = issue.issue === "missing";
  const lines = [t("steam.guide.s1"), ""];
  if (missing) lines.push(t("steam.guide.openLibrary"), t("steam.guide.install"));
  else lines.push(t("steam.guide.props"), data.branch ? t("steam.guide.beta", { branch: data.branch }) : t("steam.guide.betaAny"), t("steam.guide.wait"));
  lines.push(t("steam.guide.back", { n: missing ? 3 : 4 }));
  if (data.appId !== undefined) lines.push("", t("steam.guide.page", { id: data.appId }));
  lines.push("", t("steam.guide.s2"), "", t("steam.guide.s2text"));
  return lines;
};

/** Détails de debug (mode dev uniquement) : builds et fichiers qui diffèrent. */
const devSection = (t: Translate, data: SteamGuideData): string[] => {
  const lines: string[] = [];
  if (data.expectedBuild !== undefined) {
    lines.push(
      data.installedBuild
        ? t("steam.guide.devBuild", { expected: data.expectedBuild, installed: data.installedBuild })
        : t("steam.guide.devBuildExpected", { expected: data.expectedBuild }),
    );
  }
  const files = data.files ?? [];
  if (files.length > 0) lines.push(t("steam.guide.devFiles", { list: files.slice(0, 10).join("`, `") }));
  return lines.length > 0 ? [t("steam.guide.devTitle"), ...lines] : [];
};

/**
 * `main` : une explication simple, sans terme technique ; `details` : tout le reste (fonctionnement, autres solutions,
 * infos de debug en mode dev), affiché derrière « Plus de détails ». Sans DepotDownloader, les autres solutions
 * sont les seules et passent dans `main`.
 */
export const buildSteamGuide = (t: Translate, issue: GuideIssue, dev = false): { main: string; details: string } => {
  const data = issue.guideData;
  const simple = issue.depotOnly ? "simpleDepotOnly" : issue.issue === "missing" ? "simpleMissing" : "simpleVersion";
  const main = [`**${data.entry}**`, "", t(`steam.guide.${simple}`)];
  if (data.chosenFolder && !issue.depotOnly) main.push("", t("steam.guide.chosen"));
  const debug = dev ? devSection(t, data) : [];

  if (!issue.depotAvailable) return { main: [...main, "", ...othersSection(t, issue)].join("\n"), details: debug.join("\n") };
  main.push("", t("steam.guide.hint"));
  const details = [t("steam.guide.howTitle"), t("steam.guide.how1"), t("steam.guide.how2"), t("steam.guide.how3")];
  if (!issue.depotOnly) details.push("", ...othersSection(t, issue));
  if (debug.length > 0) details.push("", ...debug);
  return { main: main.join("\n"), details: details.join("\n") };
};
