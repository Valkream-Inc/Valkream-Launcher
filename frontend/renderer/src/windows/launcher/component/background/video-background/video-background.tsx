/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { useEffect, useMemo, memo } from "react";
import { FILL_STYLE } from "../fill-style";
import { usePageVisible } from "@/src/utils/use-page-visible";
import { useBackground } from "../../../context/background.context";
import { useGames } from "../../../context/games.context";
import type {
  VideoBackgroundProps,
  VideoBackgroundTag,
} from "./video-background.types";

function VideoBackground({ style }: VideoBackgroundProps) {
  const { actualInstance } = useGames();
  const { video, audio, image } = actualInstance.background;
  const { VideoBackgroundRef, backgroundType, isMuted } = useBackground();

  // Calcule dynamiquement le chemin source selon le type et le jeu
  const { src, type, Tag } = useMemo((): {
    src: string;
    type: string;
    Tag: VideoBackgroundTag;
  } => {
    if (backgroundType === "video") {
      return {
        src: video,
        type: "video/mp4",
        Tag: "video",
      };
    }
    return {
      src: audio,
      type: "audio/mpeg",
      Tag: "audio",
    };
  }, [backgroundType, video, audio]);

  // Options communes pour les balises <video> et <audio>
  const commonProps = useMemo(
    () => ({
      ref: VideoBackgroundRef,
      muted: isMuted,
      autoPlay: true,
      loop: true,
    }),
    [VideoBackgroundRef, isMuted]
  );

  // Fenêtre masquée ou réduite : la vidéo est mise en pause (décodage et GPU au repos), reprise au retour.
  // Seul le fond vidéo est concerné : la musique (audio) continue.
  const visible = usePageVisible();
  useEffect(() => {
    const media = VideoBackgroundRef.current;
    if (Tag !== "video" || !(media instanceof HTMLVideoElement)) return;
    if (!visible) {
      media.pause();
      return;
    }
    void media.play().catch(() => undefined); // lecture refusée (pas encore prête) : sans conséquence
  }, [visible, Tag, VideoBackgroundRef]);

  // <audio> partage les attributs média de <video> (ref, muted, autoPlay, loop)
  const MediaTag = Tag as "video";

  // Rendu unique, propre et maintenable
  return (
    <MediaTag
      {...commonProps}
      style={Tag === "video" ? { ...FILL_STYLE, ...style } : undefined}
      className={Tag === "video" ? "background" : undefined}
      playsInline={Tag === "video"}
      // Image du jeu affichée tant que la vidéo n'a pas démarré ; seules les métadonnées sont chargées d'avance
      poster={Tag === "video" ? image : undefined}
      preload={Tag === "video" ? "metadata" : undefined}
    >
      {Tag === "video" && <source src={src} type={type} />}
      {Tag === "audio" && <source src={src} type={type} />}
    </MediaTag>
  );
}

export default memo(VideoBackground);
