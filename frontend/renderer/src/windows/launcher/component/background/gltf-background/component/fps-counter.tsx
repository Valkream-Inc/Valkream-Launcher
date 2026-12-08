/**
 * @author Valkream Team
 * @license MIT-NC
 *
 * Compteur d'images par seconde léger : pas de graphique (le panneau Stats de Three redessine un canvas à chaque image
 * et faisait ramer le launcher). Un simple texte mis à jour deux fois par seconde, hors de React (aucun rendu).
 */

import { useEffect, useRef } from "react";

const REFRESH_MS = 500;

export default function FpsCounter() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      frames++;
      if (now - last >= REFRESH_MS) {
        if (ref.current) ref.current.textContent = `${Math.round((frames * 1000) / (now - last))} FPS`;
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  return <div ref={ref} className="stats" />;
}
