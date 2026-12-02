/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useGames } from "../../../../context/games.context";
import SettingToggle from "../setting-toggle";

export default function ToggleOld() {
  const { refreshChannel } = useGames();
  // Le canal de l'installation active peut changer avec ce réglage
  return <SettingToggle setting="oldEnabled" i18nPrefix="oldVersions" variant="success" onChanged={refreshChannel} />;
}
