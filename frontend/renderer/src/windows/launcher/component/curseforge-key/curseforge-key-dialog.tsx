/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Popup de saisie de la clé CurseForge quand une installation en a besoin.
 */

import { Dialog, DialogContent, DialogTitle } from "@mui/material";
import { useTranslation } from "react-i18next";

import CurseForgeKeyForm from "./curseforge-key-form";

interface Props {
  open: boolean;
  reason: "missing" | "invalid" | null;
  onClose: () => void;
  onSaved: (key: string) => void;
}

export default function CurseForgeKeyDialog({ open, reason, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {t(reason === "invalid" ? "settings.curseforgeKey.titleInvalid" : "settings.curseforgeKey.titleMissing")}
      </DialogTitle>
      <DialogContent>
        <CurseForgeKeyForm onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}
