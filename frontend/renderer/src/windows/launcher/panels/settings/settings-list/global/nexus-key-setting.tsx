/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Clé API personnelle Nexus Mods (Réglages → Launcher) : stockée localement, jamais envoyée au remote.
 */

import NexusKeyForm from "../../../../component/nexus-key/nexus-key-form";
import SettingsBox from "../../component/settings-box/settings-box";
import NexusProtocolSetting from "./nexus-protocol-setting";

function NexusKeySetting() {
  return (
    <SettingsBox warn={false} layout="column">
      <NexusKeyForm />
      <NexusProtocolSetting />
    </SettingsBox>
  );
}

export default NexusKeySetting;
