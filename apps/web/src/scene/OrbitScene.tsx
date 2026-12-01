import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LookTokens } from "../theme/index.js";

function ring(radius: number): Float32Array {
  const pts = new Float32Array(129 * 3);
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    pts.set([Math.cos(a) * radius, 0, Math.sin(a) * radius], i * 3);
  }
  return pts;
}

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

export function OrbitScene({ tokens }: { tokens: LookTokens }) {
  const group = useRef<THREE.Group>(null);
  const { density, speed, colors } = tokens.scene;
  const primary = colors[0] ?? "#ffffff";
  const secondary = colors[1] ?? primary;

  const sprite = useMemo(dotTexture, []);
  const positions = useMemo(() => {
    const arr = new Float32Array(density * 3);
    for (let i = 0; i < density; i++) {
      const r = 2 + Math.random() * 7;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 6;
      arr.set([Math.cos(theta) * r, y, Math.sin(theta) * r - 4], i * 3);
    }
    return arr;
  }, [density]);

  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * speed;
  });

  return (
    <group ref={group} rotation={[0.35, 0, 0.12]}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial color={secondary} size={0.12} map={sprite} transparent opacity={0.85} depthWrite={false} />
      </points>
      {[2.6, 3.8, 5.2].map((r, i) => (
        <lineLoop key={r} rotation={[0, i * 0.5, 0]}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[ring(r), 3]} />
          </bufferGeometry>
          <lineBasicMaterial color={primary} transparent opacity={0.28 - i * 0.06} />
        </lineLoop>
      ))}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.16, 24, 24]} />
        <meshBasicMaterial color={primary} />
      </mesh>
    </group>
  );
}
