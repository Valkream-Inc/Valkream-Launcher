/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * `zip_url` : télécharge une archive (`.zip`, ou `.tar.gz` extrait pendant le téléchargement) et l'extrait dans le dossier de l'entrée.
 * Conservation et exclusions s'appliquent fichier par fichier à l'extraction ;
 * `hash` (sha256 de l'archive `.zip`, facultatif) est vérifié avant l'extraction ;
 * l'extraction se fait d'abord dans un dossier de préparation (installation atomique).
 */

import fs from "fs";
import path from "path";

import { shouldWriteFile } from "../files/preserve.js";
import { fetchArchive } from "./archive.js";
import type { Provider } from "./types.js";
import { LocalizedError } from "../../../lib/errors/localized-error.js";

export const zipProvider: Provider = async (context) => {
  const { entry, entryDirs, tempDir, plan, platform, name, beforeCommit } = context;

  const content = entry.content;
  if (typeof content !== "string") {
    throw new LocalizedError("err.zipLinkMissing", { name, platform });
  }

  const folders = Array.isArray(entry.folder_in_zip) ? entry.folder_in_zip : undefined;
  if (folders && folders.length !== entryDirs.length) {
    throw new Error(`latest.game-details.${name}.folder_in_zip : une valeur par destination attendue`);
  }
  const stages: { directory: string; targetIndex?: number }[] = [];
  const count = folders ? entryDirs.length : 1;
  for (let index = 0; index < count; index++) {
    const targetIndex = folders ? index : undefined;
    const entryDir = targetIndex === undefined ? context.entryDir : entryDirs[targetIndex];
    const stage = path.join(tempDir, folders ? `${name}.stage.${index}` : `${name}.stage`);
    fs.rmSync(stage, { recursive: true, force: true });
    await fetchArchive(
      context,
      content,
      stage,
      (relative) =>
        folders
          ? shouldWriteFile(relative, plan, fs.existsSync(path.join(entryDir, relative)))
          : entryDirs.some((targetDir) =>
              shouldWriteFile(relative, plan, fs.existsSync(path.join(targetDir, relative))),
            ),
      name,
      typeof entry.hash === "string" ? entry.hash : undefined,
      folders?.[index],
    );
    stages.push({ directory: stage, ...(targetIndex !== undefined ? { targetIndex } : {}) });
  }

  beforeCommit();
  for (const stage of stages) {
    if (stage.targetIndex !== undefined) {
      context.commit(stage.directory, { targetIndex: stage.targetIndex });
    } else if (entryDirs.length > 1) {
      context.commit(stage.directory, {
        accept: (relative, targetIndex) =>
          shouldWriteFile(
            relative,
            plan,
            fs.existsSync(path.join(entryDirs[targetIndex], relative)),
          ),
      });
    } else {
      context.commit(stage.directory);
    }
  }

  return { hash: entry.hash };
};
