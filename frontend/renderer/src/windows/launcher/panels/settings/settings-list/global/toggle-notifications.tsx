/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { setNotificationsEnabled } from "../../../../../../utils/notify";
import SettingToggle from "../setting-toggle";

export default function ToggleNotifications() {
  return <SettingToggle setting="notificationsEnabled" i18nPrefix="settings.notifications" initial onLoaded={setNotificationsEnabled} onChanged={setNotificationsEnabled} />;
}
