import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { C } from "./theme";
import { SceneView } from "./Scenes";
import type { Spec } from "./types";

export const Video: React.FC<Spec> = ({ scenes }) => {
  let start = 0;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {scenes.map((scene, i) => {
        const from = start;
        start += scene.frames;
        return (
          <Sequence key={i} from={from} durationInFrames={scene.frames}>
            <SceneView scene={scene} />
            {scene.audio && <Audio src={staticFile(scene.audio)} />}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
