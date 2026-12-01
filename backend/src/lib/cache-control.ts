/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Politique de cache des fichiers servis. `express.static` envoie déjà ETag et Last-Modified :
 * - les fichiers de description (configs, latest, hash) doivent toujours être revalidés (`no-cache` :
 *   le launcher reçoit un 304 sans corps tant que rien ne change) ;
 * - les gros fichiers (archives, médias) peuvent être réutilisés quelques minutes par un proxy / CDN,
 *   puis sont revalidés ; le launcher vérifie de toute façon leur hash après téléchargement.
 */

const DESCRIPTION = /\.(?:ya?ml|json|md|txt)$/i;
const HEAVY = /\.(?:zip|7z|rar|gz|tar|exe|dll|pak|bin|png|jpe?g|webp|gif|mp3|ogg|mp4)$/i;

export const SHORT_CACHE_SECONDS = 300;

/** Valeur de l'en-tête `Cache-Control` pour un chemin de fichier. */
export const cacheControlFor = (filePath: string): string => {
  if (DESCRIPTION.test(filePath)) return "no-cache";
  if (HEAVY.test(filePath)) return `public, max-age=${SHORT_CACHE_SECONDS}, must-revalidate`;
  return "no-cache";
};
