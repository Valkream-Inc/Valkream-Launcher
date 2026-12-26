/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Copie d'un fichier par flux : la progression avance aussi pendant les gros fichiers (plusieurs Go),
 * contrairement à `copyFile` qui ne rend la main qu'à la fin.
 */

import fs from "fs";

const PROGRESS_INTERVAL_MS = 100;

export const copyFileWithProgress = async (
  from: string,
  to: string,
  onBytes: (bytes: number) => void,
  onChunk?: (chunk: Buffer) => void,
): Promise<void> => {
  const input = fs.createReadStream(from);
  let pendingBytes = 0;
  let lastReportedAt = 0;
  input.on("data", (chunk: Buffer) => {
    onChunk?.(chunk);
    pendingBytes += chunk.length;
    const now = Date.now();
    if (now - lastReportedAt < PROGRESS_INTERVAL_MS) return;
    onBytes(pendingBytes);
    pendingBytes = 0;
    lastReportedAt = now;
  });

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(to);
    input.once("error", (error) => {
      output.destroy();
      reject(error);
    });
    output.once("error", (error) => {
      input.destroy();
      reject(error);
    });
    output.once("close", resolve);
    input.pipe(output);
  });

  if (pendingBytes > 0) onBytes(pendingBytes);
};
