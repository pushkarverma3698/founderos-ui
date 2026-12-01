import { Canvas } from "@react-three/fiber";
import type { LookTokens } from "../theme/index.js";
import { AuroraScene } from "./AuroraScene.js";
import { HoloScene } from "./HoloScene.js";
import { OrbitScene } from "./OrbitScene.js";
import { usePageVisible } from "./usePageVisible.js";

export default function Backdrop({ tokens }: { tokens: LookTokens }) {
  const visible = usePageVisible();
  const kind = tokens.scene.kind;
  const camera =
    kind === "holo"
      ? { position: [0, 0, 4] as [number, number, number], fov: 62 }
      : { position: [0, 0, 8] as [number, number, number], fov: 55 };

  return (
    <div className="backdrop" data-testid="backdrop-webgl" data-scene={kind} aria-hidden="true">
      <Canvas
        key={kind}
        frameloop={visible ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={camera}
        gl={{ antialias: kind !== "aurora", alpha: true, powerPreference: "low-power" }}
      >
        {kind === "orbit" && <OrbitScene tokens={tokens} />}
        {kind === "holo" && <HoloScene tokens={tokens} />}
        {kind === "aurora" && <AuroraScene tokens={tokens} />}
      </Canvas>
    </div>
  );
}
