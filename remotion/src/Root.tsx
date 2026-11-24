import React from "react";
import { Composition } from "remotion";
import { Video } from "./Video";
import type { Spec } from "./types";

const empty: Spec = { title: "", fps: 30, scenes: [{ type: "title", heading: "", narration: "", frames: 30 }] };

export const Root: React.FC = () => (
  <Composition
    id="Explain"
    component={Video}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={30}
    defaultProps={empty}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, props.scenes.reduce((n, s) => n + s.frames, 0)),
      fps: props.fps,
    })}
  />
);
