/**
 * @author Valkream Team
 * @license MIT-NC
 */

import SettingToggle from "../setting-toggle";

export default function ToggleDepotCache() {
  return <SettingToggle setting="keepDepotCache" i18nPrefix="settings.depotCache" initial />;
}
