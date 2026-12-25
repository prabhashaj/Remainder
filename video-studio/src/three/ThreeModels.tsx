import "@react-three/fiber";
import React, { useMemo } from "react";
import { interpolate } from "remotion";
import * as THREE from "three";

import type { PropKind } from "../types";

/**
 * Detailed, multi-part 3D topic models with optional `explodeAmount` (0..1)
 * for `anatomy_orbit` scenes where layers separate smoothly in 3D space.
 */
export const ThreeTopicProp: React.FC<{
  propKind: PropKind;
  localFrame: number;
  fps: number;
  beatPulse: number;
  explodeAmount?: number;
  position?: [number, number, number];
}> = ({
  propKind,
  localFrame,
  fps,
  beatPulse,
  explodeAmount = 0,
  position = [1.55, 1.05, 0.15],
}) => {
  const t = localFrame / fps;
  const hover = Math.sin(t * 2.0) * 0.08;
  const rotY = t * 0.45 + beatPulse * 0.35;

  switch (propKind) {
    case "database":
      return (
        <group position={[position[0], position[1] + hover, position[2]]} rotation={[0.16, rotY, 0]}>
          {[-0.5, 0, 0.5].map((y, i) => (
            <group key={y} position={[0, y * (1 + explodeAmount * 0.85), 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.92, 0.92, 0.32, 32]} />
                <meshStandardMaterial
                  color={i === 2 ? "#f59e0b" : "#475569"}
                  metalness={0.22}
                  roughness={0.32}
                />
              </mesh>
              <mesh position={[0, 0.17, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.9, 0.025, 8, 36]} />
                <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.65} />
              </mesh>
              <mesh position={[0.62, 0, 0.64]}>
                <sphereGeometry args={[0.06, 10, 10]} />
                <meshStandardMaterial color="#34d399" emissive="#34d399" emissiveIntensity={1.6} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case "attention":
    case "neural":
      return (
        <group position={[position[0], position[1] + hover, position[2]]} rotation={[0.08, rotY * 0.7, 0]}>
          {/* 3-Layer 3D Neural Cluster */}
          {[-0.9 - explodeAmount * 0.5, 0, 0.9 + explodeAmount * 0.5].map((layerX, lIdx) => (
            <group key={lIdx} position={[layerX, 0, 0]}>
              {[-0.55, 0, 0.55].map((ny, nIdx) => (
                <mesh key={nIdx} position={[0, ny, 0]} castShadow>
                  <sphereGeometry args={[0.2, 18, 18]} />
                  <meshStandardMaterial
                    color={lIdx === 1 ? "#fbbf24" : "#38bdf8"}
                    emissive={lIdx === 1 ? "#f59e0b" : "#0284c7"}
                    emissiveIntensity={0.55 + beatPulse * 0.5}
                    roughness={0.22}
                  />
                </mesh>
              ))}
            </group>
          ))}
          {/* Glowing Connection Bars */}
          {[-0.55, 0, 0.55].map((y1) =>
            [-0.55, 0.55].map((y2) => (
              <mesh
                key={`${y1}-${y2}`}
                position={[-0.45, (y1 + y2) * 0.5, 0]}
                rotation={[0, 0, Math.atan2(y2 - y1, 0.9) + Math.PI / 2]}
              >
                <cylinderGeometry args={[0.018, 0.018, 1.05, 8]} />
                <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.8} />
              </mesh>
            )),
          )}
        </group>
      );

    case "btree":
      return (
        <group position={[position[0], position[1] + hover, position[2]]} rotation={[0.08, rotY * 0.5, 0]}>
          {/* Root Node */}
          <mesh position={[0, 0.75 + explodeAmount * 0.35, 0]} castShadow>
            <boxGeometry args={[0.75, 0.38, 0.45]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.3} />
          </mesh>
          {/* Mid Children */}
          {[-0.75, 0.75].map((x) => (
            <group key={x}>
              <mesh position={[x, 0, 0]} castShadow>
                <boxGeometry args={[0.62, 0.34, 0.4]} />
                <meshStandardMaterial color="#475569" roughness={0.35} />
              </mesh>
              <mesh position={[x * 0.5, 0.38, 0]} rotation={[0, 0, x > 0 ? 0.75 : -0.75]}>
                <cylinderGeometry args={[0.03, 0.03, 1.0, 10]} />
                <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.5} />
              </mesh>
            </group>
          ))}
          {/* Leaf Nodes */}
          {[-1.15, -0.38, 0.38, 1.15].map((x) => (
            <mesh key={x} position={[x, -0.75 - explodeAmount * 0.35, 0]} castShadow>
              <boxGeometry args={[0.48, 0.3, 0.36]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.35} />
            </mesh>
          ))}
        </group>
      );

    case "cell":
    case "atom":
      return (
        <group position={[position[0], position[1] + hover, position[2]]} rotation={[0.2, rotY, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.42, 24, 24]} />
            <meshStandardMaterial color="#fbbf24" emissive="#d97706" emissiveIntensity={0.55} />
          </mesh>
          {[0.4, -0.5, 1.2].map((tilt, i) => (
            <group key={i} rotation={[tilt, i * 0.8 + t * 0.8, 0]}>
              <mesh>
                <torusGeometry args={[0.95 + explodeAmount * 0.25, 0.03, 10, 48]} />
                <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.75} />
              </mesh>
              <mesh position={[0.95 + explodeAmount * 0.25, 0, 0]}>
                <sphereGeometry args={[0.09, 12, 12]} />
                <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={1.6} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case "rocket":
      return (
        <group position={[position[0], position[1] + hover * 1.3, position[2]]} rotation={[0.14, rotY, 0.08]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.32, 0.44, 1.3, 24]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.28} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.9 + explodeAmount * 0.35, 0]} castShadow>
            <coneGeometry args={[0.32, 0.58, 24]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.95 - explodeAmount * 0.35, 0]}>
            <coneGeometry args={[0.26, 0.65 + beatPulse * 0.25, 16]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f97316" emissiveIntensity={1.9} />
          </mesh>
        </group>
      );

    default:
      return (
        <group position={[position[0], position[1] + hover, position[2]]} rotation={[0.15, rotY, 0]}>
          <mesh castShadow>
            <dodecahedronGeometry args={[0.72, 0]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.25} metalness={0.25} />
          </mesh>
          <mesh rotation={[Math.PI / 2.4, 0, 0]}>
            <torusGeometry args={[1.1 + explodeAmount * 0.25, 0.04, 12, 48]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.85} />
          </mesh>
        </group>
      );
  }
};

/**
 * Zack D. Films-inspired 3D Cross-Section Cutaway Chamber with transparent front glass,
 * moving internal turbines/buffers, and beat-reactive packet bursts.
 */
export const ThreeCutawayMechanism: React.FC<{
  localFrame: number;
  fps: number;
  beatProgress: number;
}> = ({ localFrame, fps, beatProgress }) => {
  const t = localFrame / fps;
  const speedBoost = 1 + beatProgress * 0.9;

  return (
    <group position={[0.45, -0.35, 0]}>
      {/* Upper Surface Deck */}
      <mesh position={[0, 1.28, -0.3]} receiveShadow castShadow>
        <boxGeometry args={[5.4, 0.28, 2.6]} />
        <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.18} />
      </mesh>
      <mesh position={[0, 1.44, 0.94]}>
        <boxGeometry args={[5.44, 0.08, 0.12]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.75} />
      </mesh>

      {/* Chamber Interior Walls */}
      <mesh position={[0, 0.06, -1.48]} receiveShadow>
        <boxGeometry args={[5.4, 2.35, 0.24]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} />
      </mesh>
      <mesh position={[-2.58, 0.06, -0.2]} receiveShadow>
        <boxGeometry args={[0.24, 2.35, 2.45]} />
        <meshStandardMaterial color="#334155" roughness={0.55} />
      </mesh>
      <mesh position={[2.58, 0.06, -0.2]} receiveShadow>
        <boxGeometry args={[0.24, 2.35, 2.45]} />
        <meshStandardMaterial color="#334155" roughness={0.55} />
      </mesh>
      <mesh position={[0, -1.06, -0.2]} receiveShadow>
        <boxGeometry args={[5.4, 0.22, 2.7]} />
        <meshStandardMaterial color="#0f172a" roughness={0.55} />
      </mesh>

      {/* Cutaway Front Glass Frame Accent */}
      <mesh position={[0, 0.06, 1.02]}>
        <planeGeometry args={[4.95, 2.15]} />
        <meshPhysicalMaterial
          color="#38bdf8"
          transparent
          opacity={0.07}
          roughness={0.1}
          metalness={0.1}
        />
      </mesh>

      {/* Three Oscillating Processing Pistons/Chambers inside Cutaway */}
      {[-1.35, 0, 1.35].map((x, idx) => (
        <group
          key={x}
          position={[x, -0.28 + Math.sin(t * 2.4 * speedBoost + idx * 1.1) * 0.2, -0.25]}
        >
          <mesh castShadow>
            <cylinderGeometry args={[0.45, 0.45, 1.1, 24]} />
            <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.56, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.43, 0.028, 8, 28]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}

      {/* Luminous Energy/Data Packets Flowing Through Internal Chamber */}
      {[0, 1, 2, 3, 4, 5].map((idx) => {
        const cycle = (t * 0.62 * speedBoost + idx * 0.16) % 1;
        const yPos = interpolate(cycle, [0, 0.45, 1], [1.7, 0.45, -0.68]);
        const xPos = interpolate(cycle, [0, 0.45, 1], [-1.5 + idx * 0.6, 0, (idx - 2.5) * 0.85]);
        return (
          <mesh key={idx} position={[xPos, yPos, 0.35]}>
            <sphereGeometry args={[0.145, 16, 16]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={2.2} />
          </mesh>
        );
      })}
    </group>
  );
};

/** Curved 3D Spline Conduits linking Pedagogical Nodes with Traveling Packets */
export const ThreeFlowHighway: React.FC<{
  nodeCount: number;
  activeBeatIdx: number;
  localFrame: number;
  fps: number;
}> = ({ nodeCount, activeBeatIdx, localFrame, fps }) => {
  const count = Math.max(2, Math.min(4, nodeCount));
  const t = localFrame / fps;

  const { positions, tubeGeometry, curve } = useMemo(() => {
    const span = 5.8;
    const pts = Array.from({ length: count }).map((_, i) => {
      const ratio = count === 1 ? 0.5 : i / (count - 1);
      const x = -span / 2 + ratio * span;
      const z = Math.sin(ratio * Math.PI) * -0.95;
      return new THREE.Vector3(x, 0.85, z);
    });
    const c = new THREE.CatmullRomCurve3(pts);
    const geom = new THREE.TubeGeometry(c, 48, 0.055, 10, false);
    return { positions: pts, tubeGeometry: geom, curve: c };
  }, [count]);

  return (
    <group>
      {/* Glowing 3D Spline Conduit */}
      <mesh geometry={tubeGeometry}>
        <meshStandardMaterial color="#fbbf24" emissive="#d97706" emissiveIntensity={0.65} />
      </mesh>

      {/* Nodes */}
      {positions.map((pos, idx) => {
        const isHighlighted = idx === activeBeatIdx % count;
        const lift = isHighlighted ? 0.22 : 0;
        return (
          <group key={idx} position={[pos.x, pos.y - 0.35 + lift, pos.z]}>
            <mesh castShadow>
              <boxGeometry args={[0.98, 1.15, 0.98]} />
              <meshStandardMaterial
                color={isHighlighted ? "#1d4ed8" : "#334155"}
                roughness={0.3}
                metalness={0.2}
              />
            </mesh>
            <mesh position={[0, 0.65, 0]}>
              <cylinderGeometry args={[0.38, 0.38, 0.14, 24]} />
              <meshStandardMaterial
                color={isHighlighted ? "#fbbf24" : "#38bdf8"}
                emissive={isHighlighted ? "#f59e0b" : "#0284c7"}
                emissiveIntensity={isHighlighted ? 2.0 : 0.7}
              />
            </mesh>
          </group>
        );
      })}

      {/* Packets Traveling Along Exact 3D Curve */}
      {[0, 1, 2, 3].map((pIdx) => {
        const u = (t * 0.38 + pIdx * 0.25) % 1;
        const pt = curve.getPointAt(u);
        return (
          <mesh key={pIdx} position={[pt.x, pt.y, pt.z]}>
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={2.3} />
          </mesh>
        );
      })}
    </group>
  );
};

/** Physical 3D Tilting Scale + Vertical Comparison Pillars */
export const ThreeScaleComparison: React.FC<{
  localFrame: number;
  fps: number;
  activeBeatIdx: number;
}> = ({ localFrame, fps, activeBeatIdx }) => {
  const t = localFrame / fps;
  // Tips right when comparison advances
  const tipAngle = activeBeatIdx >= 1 ? -0.22 + Math.sin(t * 2) * 0.03 : 0.08;
  const rightHeight = activeBeatIdx >= 1 ? 2.35 : 1.15;

  return (
    <group position={[0.45, 0, 0]}>
      {/* Left Naive Slow Column */}
      <mesh position={[-1.95, 0.55, -0.4]} castShadow>
        <boxGeometry args={[1.05, 1.1, 1.05]} />
        <meshStandardMaterial color="#64748b" roughness={0.45} />
      </mesh>

      {/* Right Optimal Fast Column */}
      <mesh position={[1.95, rightHeight / 2, -0.4]} castShadow>
        <boxGeometry args={[1.05, rightHeight, 1.05]} />
        <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.35} roughness={0.28} />
      </mesh>

      {/* Central Brass Fulcrum & Tilting Beam */}
      <mesh position={[0, 1.1, 0.6]} castShadow>
        <cylinderGeometry args={[0.12, 0.22, 2.2, 16]} />
        <meshStandardMaterial color="#475569" roughness={0.35} />
      </mesh>
      <group position={[0, 2.15, 0.6]} rotation={[0, 0, tipAngle]}>
        <mesh castShadow>
          <boxGeometry args={[3.4, 0.12, 0.18]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.25} metalness={0.4} />
        </mesh>
        <mesh position={[-1.5, -0.35, 0]}>
          <cylinderGeometry args={[0.38, 0.28, 0.24, 20]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.4} />
        </mesh>
        <mesh position={[1.5, -0.35, 0]}>
          <cylinderGeometry args={[0.46, 0.36, 0.32, 20]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.6} />
        </mesh>
      </group>
    </group>
  );
};
