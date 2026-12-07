/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Popup « Notes de version » : markdown simple, un seul bouton pour fermer.
 */

import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";

import SimpleMarkdown from "../../panels/home/component/buttons-bar/simple-markdown";
import Popup from "../popup/popup";

interface Props {
  /** Markdown à afficher ; `null` : popup fermé. */
  markdown: string | null;
  version?: string;
  onClose: () => void;
}

export default function ChangelogDialog({ markdown, version, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Popup
      open={markdown !== null}
      onClose={onClose}
      type="info"
      title={version ? t("changelog.titleVersion", { version }) : t("changelog.title")}
      message={<Box sx={{ maxHeight: "50vh", overflowY: "auto", textAlign: "left", pr: 1, "& .MuiTypography-root": { color: "inherit" } }}>{markdown && <SimpleMarkdown source={markdown} />}</Box>}
      buttons={[{ text: t("common.close"), action: onClose, variant: "main" }]}
    />
  );
}
