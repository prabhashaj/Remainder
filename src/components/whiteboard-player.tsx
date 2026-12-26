import { Player } from "@remotion/player";
import React, { useMemo } from "react";

import { WhiteboardVideo } from "@/components/remotion/WhiteboardVideo";
import {
  WB_FPS,
  WB_HEIGHT,
  WB_WIDTH,
  type WhiteboardStoryboard,
} from "@/lib/whiteboard-schema";

export const WhiteboardStudioPlayer: React.FC<{
  storyboard: WhiteboardStoryboard;
}> = ({ storyboard }) => {
  const durationInFrames = useMemo(() => {
    const frames = Math.round((storyboard.totalDurationMs / 1000) * WB_FPS);
    return Math.max(45, frames);
  }, [storyboard.totalDurationMs]);

  return (
    <div className="w-full overflow-hidden rounded-2xl border border-border/80 bg-[#09090b] shadow-2xl">
      <div className="relative aspect-video w-full">
        <Player
          key={`${storyboard.id}-${durationInFrames}-${storyboard.audioUrl ? "voiced" : "silent"}`}
          component={WhiteboardVideo}
          inputProps={storyboard}
          durationInFrames={durationInFrames}
          fps={WB_FPS}
          compositionWidth={WB_WIDTH}
          compositionHeight={WB_HEIGHT}
          controls
          showVolumeControls
          allowFullscreen
          spaceKeyToPlayOrPause
          style={{
            width: "100%",
            height: "100%",
          }}
        />
      </div>
    </div>
  );
};
