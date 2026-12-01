import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LookTokens } from "../theme/index.js";

const SPAN = 60;

function gridPositions(cells: number): Float32Array {
  const half = SPAN / 2;
  const step = SPAN / cells;
  const out: number[] = [];
  for (let i = 0; i <= cells; i++) {
    const p = -half + i * step;
    out.push(-half, 0, p, half, 0, p); // lines across
    out.push(p, 0, -half, p, 0, half); // lines receding
  }
  return new Float32Array(out);
}

export function HoloScene({ tokens }: { tokens: LookTokens }) {
  const floor = useRef<THREE.Group>(null);
  const { density, speed, colors } = tokens.scene;
  const line = colors[0] ?? "#00e5ff";
  const dim = colors[1] ?? line;
  const positions = useMemo(() => gridPositions(density), [density]);
  const step = SPAN / density;

  useFrame((state) => {
    if (floor.current) floor.current.position.z = (state.clock.elapsedTime * speed) % step;
  });

  return (
    <>
      <fog attach="fog" args={[tokens.color.bg, 6, 24]} />
      <group position={[0, -1.6, 0]}>
        <group ref={floor}>
          <lineSegments>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            </bufferGeometry>
            <lineBasicMaterial color={line} transparent opacity={0.9} />
          </lineSegments>
        </group>
        <mesh position={[0, 4.5, -18]}>
          <ringGeometry args={[3.1, 3.18, 96]} />
          <meshBasicMaterial color={dim} transparent opacity={0.8} />
        </mesh>
        <mesh position={[0, 4.5, -18]}>
          <ringGeometry args={[4.6, 4.64, 96]} />
          <meshBasicMaterial color={line} transparent opacity={0.4} />
        </mesh>
      </group>
    </>
  );
}
