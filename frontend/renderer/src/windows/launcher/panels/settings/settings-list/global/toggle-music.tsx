/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useBackground } from "../../../../context/background.context";
import SettingToggle from "../setting-toggle";

export default function ToggleMusic() {
  const { mute, unmute } = useBackground();
  const apply = (enabled: boolean) => (enabled ? unmute() : mute());
  return <SettingToggle setting="musicEnabled" i18nPrefix="settings.music" onLoaded={apply} onChanged={apply} />;
}
