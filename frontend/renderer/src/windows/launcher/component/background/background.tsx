/**
 * @author Valkream Team
 * @license MIT-NC
 */

import { lazy, Suspense } from "react";

import "./background.css";
import ImgBackground from "./img-background/img-background";
import VideoBackground from "./video-background/video-background";

// three.js / drei sont lourds : chargés seulement si le fond 3D est choisi
const GltfBackground = lazy(() => import("./gltf-background/gltf-background"));

import { useBackground } from "../../context/background.context";

function Background() {
  const { backgroundType } = useBackground();

  return (
    <>
      <ImgBackground />
      <VideoBackground
        style={{ display: backgroundType === "video" ? "block" : "none" }}
      />
      {backgroundType === "3d" && (
        <Suspense fallback={null}>
          <GltfBackground />
        </Suspense>
      )}
    </>
  );
}

export default Background;
