import React from "react";
import { Composition } from "remotion";
import { BridgeShort, BRIDGE_FRAMES } from "./videos/se_intro/Bridge";
import { OversleepShort, OVERSLEEP_FRAMES } from "./videos/oversleep/Bridge";
import { LateSleepShort, LATE_SLEEP_FRAMES } from "./videos/late_sleep/Bridge";
import { UACampShort, UA_CAMP_FRAMES } from "./videos/ua_camp/Bridge";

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
        defaultProps={{ fastMode: false, subtitles: true }}
      />
      <Composition
        id="OversleepShort"
        component={OversleepShort}
        durationInFrames={OVERSLEEP_FRAMES}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ fastMode: false, subtitles: true }}
      />
      <Composition
        id="LateSleepShort"
        component={LateSleepShort}
        durationInFrames={LATE_SLEEP_FRAMES}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ fastMode: false, subtitles: true }}
      />
      <Composition
        id="UACampShort"
        component={UACampShort}
        durationInFrames={UA_CAMP_FRAMES}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{ fastMode: false, subtitles: true }}
      />
    </>
  );
};
