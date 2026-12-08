/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useGames } from "../../../../context/games.context";
import SettingToggle from "../setting-toggle";

export default function ToggleBeta() {
  const { refreshChannel } = useGames();
  // Le canal de l'installation active (stable / beta) change avec ce réglage
  return <SettingToggle setting="betaEnabled" i18nPrefix="beta" warn variant="success" onChanged={refreshChannel} />;
}
