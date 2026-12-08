/**
 * @author Valkream Team
 * @license MIT-NC
 */

import SettingToggle from "../setting-toggle";

/** Option admin : garder la version précédente de chaque entrée mise à jour (retour en arrière possible). */
export default function ToggleRollbackBackups() {
  return <SettingToggle setting="rollbackBackups" i18nPrefix="rollbackBackups" initial variant="success" />;
}
