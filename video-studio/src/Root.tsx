import React from "react";
import { Composition } from "remotion";

import { CourseExplainerVideo } from "./compositions/CourseExplainerVideo";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type StudioVideoProps,
} from "./types";

const DEFAULT_SAMPLE_PROPS: StudioVideoProps = {
  title: "How LSM-Trees Speed Up Database Writes",
  subtitle: "Why sequential append-only buffers outperform random in-place updates",
  topic: "Database Internals",
  totalDurationMs: 18000,
  captions: [
    { text: "Why", startMs: 100, endMs: 400 },
    { text: "do", startMs: 400, endMs: 650 },
    { text: "random", startMs: 650, endMs: 1100 },
    { text: "writes", startMs: 1100, endMs: 1600 },
    { text: "stall", startMs: 1600, endMs: 2100 },
    { text: "disks?", startMs: 2100, endMs: 2700 },
  ],
  scenes: [
    {
      id: "scene-1",
      kind: "scenario_stage",
      chapterTitle: "The Bottleneck",
      headline: "Why Random Disk Writes Stall",
      subheadline: "Updating scattered disk pages forces slow mechanical seeks.",
      narration: "Why do random writes stall disks under heavy traffic?",
      environment: "server_hall",
      propKind: "database",
      characterMood: "thinking",
      actionBeats: [
        { cuePhrase: "random writes", action: "focus", label: "Scattered Page Updates", cueMs: 650 },
        { cuePhrase: "heavy traffic", action: "pulse", label: "Disk Seek Queue Builds", cueMs: 2500 },
      ],
      startMs: 0,
      durationMs: 6000,
    },
    {
      id: "scene-2",
      kind: "cutaway_mechanism",
      chapterTitle: "Inside the Engine",
      headline: "Peeling Back the Write Path",
      subheadline: "Incoming writes stay sequential inside fast memory buffers.",
      narration: "Look beneath the surface into the fast memory buffer.",
      environment: "server_hall",
      propKind: "database",
      characterMood: "pointing",
      cutawayTopLabel: "Incoming Write Stream",
      cutawayBottomLabel: "Append-Only Memory Buffer",
      actionBeats: [
        { cuePhrase: "beneath the surface", action: "focus", label: "Cutaway View", cueMs: 6500 },
        { cuePhrase: "memory buffer", action: "accelerate", label: "Instant RAM Append", cueMs: 8500 },
      ],
      startMs: 6000,
      durationMs: 6000,
    },
    {
      id: "scene-3",
      kind: "scale_comparison",
      chapterTitle: "Performance",
      headline: "Random Seek vs Sequential Flush",
      subheadline: "Batching sorted flushes turns random overhead into linear speed.",
      narration: "Compare random updates against sequential batch flushes.",
      environment: "optics_lab",
      propKind: "scale",
      characterMood: "explaining",
      leftLabel: "B-Tree In-Place Seek",
      rightLabel: "LSM Sequential Flush",
      actionBeats: [
        { cuePhrase: "random updates", action: "focus", label: "Random I/O Bottleneck", cueMs: 12500 },
        { cuePhrase: "sequential batch", action: "compare_tip", label: "Order-of-Magnitude Throughput", cueMs: 14500 },
      ],
      startMs: 12000,
      durationMs: 6000,
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CourseExplainer"
      component={CourseExplainerVideo}
      durationInFrames={540}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      defaultProps={DEFAULT_SAMPLE_PROPS}
      calculateMetadata={({ props }) => {
        const frames = Math.max(
          90,
          Math.ceil((props.totalDurationMs / 1000) * VIDEO_FPS),
        );
        return {
          durationInFrames: frames,
          fps: VIDEO_FPS,
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
        };
      }}
    />
  );
};
