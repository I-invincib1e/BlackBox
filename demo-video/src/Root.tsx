import { Composition } from "remotion";
import { BlackBoxDemo } from "./BlackBoxDemo";
import { DURATION_FRAMES, FPS, HEIGHT, WIDTH } from "./timeline";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="BlackBoxDemo"
      component={BlackBoxDemo}
      durationInFrames={DURATION_FRAMES}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
  );
};
