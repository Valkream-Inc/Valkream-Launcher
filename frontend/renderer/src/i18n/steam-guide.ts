/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Mode d'emploi du popup Steam (solution recommandée + autres solutions repliées), construit dans l'interface à partir des clés `steam.guide.*` :
 * un changement de langue s'applique tout de suite (le main n'envoie plus que des données).
 */

import type { SteamGuideData, SteamSourceIssue } from "@shared/types";

type Translate = (key: string, vars?: Record<string, unknown>) => string;

/** Fragment « (build X, installé : Y) » ou chaîne vide. */
const buildText = (t: Translate, data: SteamGuideData, withInstalled: boolean): string => {
  if (data.expectedBuild === undefined) return "";
  const installed = withInstalled && data.installedBuild ? t("steam.guide.installed", { build: data.installedBuild }) : "";
  return t("steam.guide.build", { expected: data.expectedBuild, installed });
};

type GuideIssue = Pick<SteamSourceIssue, "issue" | "depotAvailable" | "depotOnly" | "guideData">;

/** Solution recommandée : DepotDownloader, avec ce qu'il faut avoir sous la main et ce que le launcher ne voit jamais. */
const depotSection = (t: Translate): string[] => [
  t("steam.guide.recommended"),
  "",
  t("steam.guide.recommendedText"),
  "",
  t("steam.guide.prereqTitle"),
  t("steam.guide.prereqApp"),
  t("steam.guide.prereqGuard"),
  t("steam.guide.prereqGame"),
  "",
  t("steam.guide.reassure"),
];

/** Alternatives sans QR code : installer la bonne version dans Steam, ou indiquer un dossier. */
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

/**
 * `main` : le problème et la solution à mettre en avant ; `others` : les autres solutions (vide si DepotDownloader
 * est la seule), que l'interface replie derrière « Voir d'autres solutions ».
 */
export const buildSteamGuide = (t: Translate, issue: GuideIssue): { main: string; others: string } => {
  const data = issue.guideData;
  if (issue.depotOnly) {
    return {
      main: [
        t("steam.guide.depotTitle", { entry: data.entry }),
        "",
        t("steam.guide.depotOnly"),
        "",
        t("steam.guide.depotOnlyWhy", { build: buildText(t, data, false) }),
        "",
        ...depotSection(t),
      ].join("\n"),
      others: "",
    };
  }

  const missing = issue.issue === "missing";
  const files = data.files ?? [];
  const main = [
    t(missing ? "steam.guide.missingTitle" : "steam.guide.versionTitle", { entry: data.entry }),
    "",
    missing
      ? t("steam.guide.missing")
      : t("steam.guide.version", {
          build: buildText(t, data, true),
          files: files.length > 0 ? t("steam.guide.files", { list: files.slice(0, 3).join("`, `") }) : "",
        }),
  ];
  if (data.chosenFolder) main.push("", t("steam.guide.chosen"));
  const others = othersSection(t, issue);
  // Sans DepotDownloader, les « autres solutions » sont les seules : affichées directement
  if (!issue.depotAvailable) return { main: [...main, "", ...others].join("\n"), others: "" };
  return { main: [...main, "", ...depotSection(t)].join("\n"), others: others.join("\n") };
};
