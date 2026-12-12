import React from "react";
import { Composition } from "remotion";
import { BridgeShort, BRIDGE_FRAMES } from "./videos/se_intro/Bridge";
import { OversleepShort, OVERSLEEP_FRAMES } from "./videos/oversleep/Bridge";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="SEIntroShort"
        component={BridgeShort}
        durationInFrames={BRIDGE_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="OversleepShort"
        component={OversleepShort}
        durationInFrames={OVERSLEEP_FRAMES}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
