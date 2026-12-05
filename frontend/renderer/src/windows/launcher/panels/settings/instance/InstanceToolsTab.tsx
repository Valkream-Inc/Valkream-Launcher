/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Onglet Tools (admin) : l'assistant de mise à jour (`tools/update/`) couvre tout le parcours — source, entrées,
 * Steam, mods, notes / événement / maintenance, résumé et enregistrement de l'arborescence.
 */

import UpdateAssistant from "./tools/update/UpdateAssistant";

export default function InstanceToolsTab() {
  return <UpdateAssistant />;
}
