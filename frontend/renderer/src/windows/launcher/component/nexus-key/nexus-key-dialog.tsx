/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Popup « clé API Nexus Mods » affichée quand une installation Nexus n'a pas (ou plus) de clé valable.
 */

import { Dialog, DialogContent, DialogTitle } from "@mui/material";
import { useTranslation } from "react-i18next";

import NexusKeyForm from "./nexus-key-form";

interface Props {
  open: boolean;
  /** `invalid` : la clé enregistrée a été refusée par Nexus. */
  reason: "missing" | "invalid" | null;
  onClose: () => void;
  /** Clé valide enregistrée : l'installation peut reprendre. */
  onSaved: () => void;
}

export default function NexusKeyDialog({ open, reason, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t(reason === "invalid" ? "settings.nexusKey.titleInvalid" : "settings.nexusKey.titleMissing")}</DialogTitle>
      <DialogContent>
        <NexusKeyForm tutorial onSaved={(key) => key && onSaved()} />
      </DialogContent>
    </Dialog>
  );
}
