/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Aides communes de l'assistant admin : affichage d'une erreur.
 */

import { enqueueSnackbar } from "notistack";

export const fail = (error: unknown) =>
  enqueueSnackbar(error instanceof Error ? error.message : String(error), {
    variant: "error",
  });
