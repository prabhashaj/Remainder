import "@react-three/fiber";
import React, { useMemo } from "react";
import { interpolate } from "remotion";

import type { EnvironmentTheme } from "../types";

/**
 * Rich, topic-matching 3D environments (server hall, neural cosmos,
 * organic nature lab, optics lab, studio desk) adding architectural depth.
 */
export const ThreeEnvironmentSet: React.FC<{
  environment: EnvironmentTheme;
  localFrame: number;
  fps: number;
}> = ({ environment, localFrame, fps }) => {
  const t = localFrame / fps;

  const dustMotes = useMemo(
    () =>
      Array.from({ length: 18 }).map((_, i) => ({
        x: ((i * 7.3) % 14) - 7,
        y: 0.6 + ((i * 3.1) % 4.2),
        z: -1.5 - ((i * 2.9) % 5.5),
        speed: 0.35 + (i % 4) * 0.15,
      })),
    [],
  );

  return (
    <group>
      {/* Base Ground Stage */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial
          color={
            environment === "nature_lab"
              ? "#14532d"
              : environment === "neural_cosmos"
                ? "#0b1120"
                : "#11131a"
          }
          roughness={0.82}
          metalness={0.08}
        />
      </mesh>

      {/* Server Hall Flanking Telemetry Racks */}
      {environment === "server_hall" && (
        <group>
          {[-4.8, -4.8, 4.8, 4.8].map((x, idx) => {
            const z = idx % 2 === 0 ? -2.2 : -5.4;
            return (
              <group key={`${x}-${z}`} position={[x, 1.5, z]}>
                <mesh castShadow>
                  <boxGeometry args={[1.4, 3.0, 1.6]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.25} />
                </mesh>
                {[-0.8, -0.2, 0.4, 1.0].map((ly, j) => (
                  <mesh key={ly} position={[x < 0 ? 0.72 : -0.72, ly, 0.3]}>
                    <sphereGeometry args={[0.06, 8, 8]} />
                    <meshStandardMaterial
                      color={(idx + j) % 2 === 0 ? "#fbbf24" : "#38bdf8"}
                      emissive={(idx + j) % 2 === 0 ? "#fbbf24" : "#38bdf8"}
                      emissiveIntensity={1.2 + Math.sin(t * 4 + j) * 0.6}
                    />
                  </mesh>
                ))}
              </group>
            );
          })}
          {/* Perspective Floor Light Guide Strips */}
          {[-2.8, 2.8].map((gx) => (
            <mesh key={gx} position={[gx, 0.01, -3]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.08, 18]} />
              <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.9} />
            </mesh>
          ))}
        </group>
      )}

      {/* Neural Cosmos Orbital Rings & Floating Energy Nodes */}
      {environment === "neural_cosmos" && (
        <group position={[0, 1.6, -4.2]}>
          <mesh rotation={[0.45, t * 0.12, 0]}>
            <torusGeometry args={[4.4, 0.03, 10, 64]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.85} />
          </mesh>
          <mesh rotation={[-0.35, -t * 0.09, 0.4]}>
            <torusGeometry args={[5.6, 0.025, 10, 64]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.75} />
          </mesh>
        </group>
      )}

      {/* Nature Lab Terraced Field, Stylized Trees & Water Stream */}
      {environment === "nature_lab" && (
        <group>
          {/* Flowing water channel */}
          <mesh rotation={[-Math.PI / 2, 0, 0.15]} position={[0.4, 0.02, -2.5]}>
            <planeGeometry args={[2.2, 24]} />
            <meshStandardMaterial color="#0ea5e9" emissive="#0284c7" emissiveIntensity={0.4} roughness={0.2} />
          </mesh>
          {[
            [-4.4, -3.2],
            [4.6, -3.8],
            [-5.2, -6.2],
          ].map(([tx, tz], i) => (
            <group key={i} position={[tx, 0, tz]}>
              <mesh position={[0, 0.75, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.2, 1.5, 12]} />
                <meshStandardMaterial color="#78350f" roughness={0.85} />
              </mesh>
              <mesh position={[0, 1.85, 0]} castShadow>
                <sphereGeometry args={[0.85, 16, 16]} />
                <meshStandardMaterial color="#16a34a" roughness={0.7} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* Optics / Studio Precision Pedestal Rings */}
      {(environment === "optics_lab" || environment === "studio_desk") && (
        <group position={[0.6, 0.02, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.4, 2.52, 48]} />
            <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.55} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[3.9, 3.98, 64]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.35} />
          </mesh>
        </group>
      )}

      {/* Atmospheric Floating Motes */}
      {dustMotes.map((m, idx) => {
        const yOffset = interpolate(((t * m.speed + idx * 0.1) % 1), [0, 0.5, 1], [0, 0.35, 0]);
        return (
          <mesh key={idx} position={[m.x, m.y + yOffset, m.z]}>
            <sphereGeometry args={[0.04, 8, 8]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? "#fbbf24" : "#38bdf8"}
              emissive={idx % 2 === 0 ? "#fbbf24" : "#38bdf8"}
              emissiveIntensity={1.4}
            />
          </mesh>
        );
      })}
    </group>
  );
};
