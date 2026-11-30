/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Crée les fichiers remote d'un nouveau jeu (squelette valide, à compléter) :
 *
 *   yarn new:game <id> [--platforms win32,linux] [--out backend/public/games]
 *
 * → <out>/<id>/index.config.json   (plateformes, canal stable)
 * → <out>/<id>/latest/latest.yml   (une entrée `empty` à remplacer par le vrai type : zip_url, steam_library…)
 *
 * N'écrase jamais un fichier existant. Ensuite : déclarer le jeu côté launcher (config main + render), voir doc/instance-system.
 */

import fs from "node:fs";
import path from "node:path";

const PLATFORMS = ["win32", "linux", "darwin"] as const;
const ID_PATTERN = /^[A-Za-z0-9._-]+$/;

export interface NewGameFiles {
  /** Chemin relatif au dossier du jeu → contenu. */
  index: Record<string, unknown>;
  latest: Record<string, unknown>;
  latestYaml: string;
}

/** Contenu des fichiers d'un nouveau jeu : sert au script ET aux tests (qui les passent au validateur). */
export const buildNewGame = (id: string, platforms: readonly string[] = ["win32"]): NewGameFiles => {
  if (!ID_PATTERN.test(id)) throw new Error(`identifiant invalide : « ${id} » (lettres, chiffres, . _ -)`);
  const unknown = platforms.filter((platform) => !(PLATFORMS as readonly string[]).includes(platform));
  if (unknown.length > 0) throw new Error(`plateforme inconnue : ${unknown.join(", ")} (${PLATFORMS.join(", ")})`);

  const index = {
    schemaVersion: 1,
    id,
    requiredSpaceMb: 1000,
    enabled: Object.fromEntries(PLATFORMS.map((platform) => [platform, platforms.includes(platform)])),
    channels: { stable: `/games/${id}/latest/latest.yml` },
  };
  const latest = {
    version: "0.1.0",
    buildDate: new Date().toISOString(),
    "game-base": { game: { version: "0.1.0", type: "empty" } },
  };
  const latestYaml = [
    `# Squelette de ${id} : remplacer l'entrée \`empty\` par le vrai provider (zip_url, hash_url, steam_library…).`,
    "# Voir doc/instance-system/README.md et doc/instance-system/examples/.",
    "",
    `version: ${latest.version}`,
    `buildDate: ${latest.buildDate}`,
    "",
    "game-base:",
    "  game:",
    `    version: ${latest["game-base"].game.version}`,
    "    type: empty",
    "",
    "game-details: {}",
    "",
  ].join("\n");
  return { index, latest, latestYaml };
};

const main = (): void => {
  const args = process.argv.slice(2);
  let platforms = ["win32"];
  let out = "backend/public/games";
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--platforms") platforms = (args[++i] ?? "").split(",").filter(Boolean);
    else if (args[i] === "--out") out = args[++i] ?? out;
    else positional.push(args[i]);
  }
  const [id] = positional;
  if (!id) throw new Error("usage : yarn new:game <id> [--platforms win32,linux] [--out dossier]");

  const files = buildNewGame(id, platforms);
  const base = path.resolve(process.cwd(), out, id);
  const targets: [string, string][] = [
    [path.join(base, "index.config.json"), `${JSON.stringify(files.index, null, 2)}\n`],
    [path.join(base, "latest", "latest.yml"), files.latestYaml],
  ];
  const existing = targets.filter(([file]) => fs.existsSync(file));
  if (existing.length > 0) throw new Error(`déjà présent, rien n'est écrasé : ${existing.map(([file]) => file).join(", ")}`);
  for (const [file, content] of targets) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`✔ ${file}`);
  }
  console.log("Reste à faire : déclarer le jeu dans la config main (indexUrl, entryPaths) et render, voir doc/instance-system.");
};

// Exécuté en ligne de commande seulement (pas à l'import par les tests)
if (process.argv[1] && /^new-game\.[cm]?[jt]s$/.test(path.basename(process.argv[1]))) {
  try {
    main();
  } catch (error) {
    console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
