/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Local CurseForge API key used only for CurseForge modpack installation.
 */

import SettingsBox from "../../component/settings-box/settings-box";
import CurseForgeKeyForm from "../../../../component/curseforge-key/curseforge-key-form";

export default function CurseForgeKeySetting() {
  return (
    <SettingsBox warn={false} layout="column">
      <CurseForgeKeyForm />
    </SettingsBox>
  );
}
