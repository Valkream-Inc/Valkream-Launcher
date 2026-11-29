/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useEffect, useState } from "react";

/** `false` quand la fenêtre est masquée ou réduite : le rendu 3D est alors suspendu. */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}
