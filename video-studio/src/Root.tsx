import React from "react";
import { Composition } from "remotion";

import { CourseExplainerVideo } from "../../src/components/remotion/CourseExplainerVideo";
import { WhiteboardVideo } from "../../src/components/remotion/WhiteboardVideo";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type StudioVideoProps,
} from "../../src/lib/course-reel-schema";
import {
  SAMPLE_WHITEBOARD_STORYBOARD,
  WB_FPS,
  WB_HEIGHT,
  WB_WIDTH,
} from "../../src/lib/whiteboard-schema";

const DEFAULT_SAMPLE_PROPS: StudioVideoProps = {
  title: "How K-Means Discovers Hidden Clusters",
  subtitle: "Iterative centroid updates partition unlabeled data cleanly",
  topic: "Machine Learning",
  totalDurationMs: 18000,
  captions: [
    { text: "Start", startMs: 100, endMs: 450 },
    { text: "with", startMs: 450, endMs: 750 },
    { text: "unlabeled", startMs: 750, endMs: 1300 },
    { text: "scattered", startMs: 1300, endMs: 1900 },
    { text: "points.", startMs: 1900, endMs: 2500 },
  ],
  scenes: [
    {
      id: "scene-1",
      kind: "particle_clustering",
      chapterTitle: "Visual Intuition",
      headline: "Finding Natural Groups",
      subheadline: "Centroids pull nearby points into distinct clusters.",
      narration: "Start with unlabeled scattered points, drop centroids, and assign nearby points.",
      transitionStyle: "slide",
      accentHue: "gold",
      clusterNames: ["High-Value", "Occasional", "New"],
      axisX: "Purchase Frequency",
      axisY: "Order Size",
      actionBeats: [
        { cuePhrase: "unlabeled scattered", action: "focus", label: "Raw Data", cueMs: 750 },
        { cuePhrase: "drop centroids", action: "pulse", label: "Centroid Pull", cueMs: 3200 },
      ],
      startMs: 0,
      durationMs: 6500,
    },
    {
      id: "scene-2",
      kind: "curve_landscape",
      chapterTitle: "Convergence",
      headline: "Minimizing Cluster Variance",
      subheadline: "Each step lowers total distance to cluster centers.",
      narration: "Each iteration moves points smoothly toward the valley floor.",
      transitionStyle: "wipe",
      accentHue: "cyan",
      curveShape: "valley",
      axisX: "Iterations",
      axisY: "Inertia Cost",
      markerLabels: ["Random Init", "Stable Optimum"],
      actionBeats: [
        { cuePhrase: "moves points", action: "focus", label: "Variance Drops", cueMs: 7000 },
      ],
      startMs: 6500,
      durationMs: 5500,
    },
    {
      id: "scene-3",
      kind: "cycle_feedback",
      chapterTitle: "The Loop",
      headline: "Assign, Update, Repeat",
      subheadline: "Two alternating steps stabilize every centroid.",
      narration: "Alternate between assigning points and updating centroids until convergence.",
      transitionStyle: "zoom",
      accentHue: "emerald",
      diagramNodes: [
        { id: "c1", label: "Place Centers", role: "Init" },
        { id: "c2", label: "Assign Nearest", role: "Cluster" },
        { id: "c3", label: "Recalculate Mean", role: "Update" },
      ],
      actionBeats: [
        { cuePhrase: "assigning points", action: "focus", label: "Assign Step", cueMs: 12600 },
        { cuePhrase: "updating centroids", action: "pulse", label: "Update Step", cueMs: 15000 },
      ],
      startMs: 12000,
      durationMs: 6000,
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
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
      <Composition
        id="WhiteboardExplainer"
        component={WhiteboardVideo}
        durationInFrames={Math.ceil(
          (SAMPLE_WHITEBOARD_STORYBOARD.totalDurationMs / 1000) * WB_FPS,
        )}
        fps={WB_FPS}
        width={WB_WIDTH}
        height={WB_HEIGHT}
        defaultProps={SAMPLE_WHITEBOARD_STORYBOARD}
        calculateMetadata={({ props }) => {
          const frames = Math.max(
            60,
            Math.ceil((props.totalDurationMs / 1000) * WB_FPS),
          );
          return {
            durationInFrames: frames,
            fps: WB_FPS,
            width: WB_WIDTH,
            height: WB_HEIGHT,
          };
        }}
      />
    </>
  );
};
