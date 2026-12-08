/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Clé API personnelle Nexus Mods (Réglages → Launcher) : stockée localement, jamais envoyée au remote.
 */

import NexusKeyForm from "../../../../component/nexus-key/nexus-key-form";
import SettingsBox from "../../component/settings-box/settings-box";

function NexusKeySetting() {
  return (
    <SettingsBox warn={false} layout="column">
      <NexusKeyForm />
    </SettingsBox>
  );
}

export default NexusKeySetting;
