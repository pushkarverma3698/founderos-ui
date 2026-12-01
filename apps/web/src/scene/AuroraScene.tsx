import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LookTokens } from "../theme/index.js";

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uAspect;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uBase;

float blob(vec2 p, vec2 c, float r) {
  float d = length((p - c) * vec2(uAspect, 1.0));
  return smoothstep(r, 0.0, d);
}

void main() {
  vec2 p = vUv;
  float t = uTime;
  vec3 col = uBase;
  col += uA * blob(p, vec2(0.25 + 0.18 * sin(t * 0.7), 0.78 + 0.1 * cos(t * 0.5)), 0.75) * 0.5;
  col += uB * blob(p, vec2(0.78 + 0.14 * cos(t * 0.6), 0.55 + 0.16 * sin(t * 0.8)), 0.7) * 0.42;
  col += uC * blob(p, vec2(0.5 + 0.25 * sin(t * 0.4 + 2.0), 0.15 + 0.1 * cos(t * 0.9)), 0.8) * 0.4;
  float ribbon = sin(p.x * 5.0 + t * 0.9 + sin(p.y * 3.0 + t * 0.5) * 1.6);
  col += uA * 0.05 * smoothstep(0.6, 1.0, ribbon) * (1.0 - p.y);
  gl_FragColor = vec4(col, 1.0);
}`;

export function AuroraScene({ tokens }: { tokens: LookTokens }) {
  const { colors, speed } = tokens.scene;
  const material = useMemo(() => {
    const c = (i: number) => new THREE.Color(colors[i] ?? colors[0] ?? "#ffffff");
    return new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: 1 },
        uA: { value: c(0) },
        uB: { value: c(1) },
        uC: { value: c(2) },
        uBase: { value: new THREE.Color(tokens.color.bg) },
      },
    });
  }, [colors, tokens.color.bg]);

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime * speed * 4;
    material.uniforms.uAspect.value = state.size.width / state.size.height;
  });

  return (
    <mesh frustumCulled={false} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
