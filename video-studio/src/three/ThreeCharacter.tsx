import "@react-three/fiber";
import React from "react";
import { spring } from "remotion";

import type { StudioScene } from "../types";

/**
 * Jointed 3D presenter with shoulder+elbow arms, expressive eyebrows/eyes,
 * conversational gestures, and mouth movement synchronized to spoken TTS words.
 */
export const ThreeCharacter: React.FC<{
  localFrame: number;
  fps: number;
  mood: StudioScene["characterMood"];
  isSpeakingNow: boolean;
  beatPulse: number;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
}> = ({
  localFrame,
  fps,
  mood,
  isSpeakingNow,
  beatPulse,
  position = [-2.2, 0, 0.6],
  rotationY = 0.34,
  scale = 1,
}) => {
  const entrance = spring({ frame: localFrame, fps, config: { damping: 14, stiffness: 120 } });
  const t = localFrame / fps;

  // Natural breathing & weight shift
  const breath = Math.sin(t * 2.2) * 0.025;
  const swayZ = Math.sin(t * 1.1) * 0.025;

  // Blinking cycle every ~3.2s
  const blinkFrame = localFrame % Math.round(fps * 3.2);
  const eyeScaleY = blinkFrame >= 2 && blinkFrame <= 6 ? 0.1 : 1;

  // Head motion synced to speech activity & beat impulses
  const speechWave = isSpeakingNow ? Math.sin(t * 14) * 0.5 + 0.5 : 0;
  const headNod = (isSpeakingNow ? Math.sin(t * 4.5) * 0.05 : Math.sin(t * 1.5) * 0.02) + beatPulse * 0.08;
  const headTurn = mood === "pointing" ? -0.18 : Math.sin(t * 1.6) * 0.12;

  // Jointed shoulder + elbow kinematics per mood
  let lShoulderX = -0.25 + (isSpeakingNow ? Math.sin(t * 3.4) * 0.22 : Math.sin(t * 1.4) * 0.05);
  let lElbowX = -0.55 - speechWave * 0.2;
  let rShoulderX = -0.35 + (isSpeakingNow ? Math.cos(t * 3.8) * 0.25 : Math.cos(t * 1.4) * 0.06);
  let rShoulderZ = -0.16;
  let rElbowX = -0.6 - speechWave * 0.25;

  if (mood === "pointing") {
    rShoulderX = -1.15 - beatPulse * 0.2;
    rShoulderZ = -0.45;
    rElbowX = -0.25;
  } else if (mood === "thinking") {
    rShoulderX = -1.25;
    rShoulderZ = 0.22;
    rElbowX = -1.15;
  } else if (mood === "inspecting") {
    lShoulderX = -0.75;
    lElbowX = -0.85;
    rShoulderX = -0.75;
    rElbowX = -0.85;
  } else if (mood === "celebrating") {
    lShoulderX = -2.1 + Math.sin(t * 4.2) * 0.14;
    rShoulderX = -2.1 + Math.cos(t * 4.2) * 0.14;
    lElbowX = -0.35;
    rElbowX = -0.35;
  }

  return (
    <group
      position={[position[0], position[1] + (1 - entrance) * -0.35, position[2]]}
      rotation={[0, rotationY, swayZ]}
      scale={(0.84 + entrance * 0.16) * scale}
    >
      {/* Left & Right Trousers Legs */}
      {[-0.2, 0.2].map((x, idx) => (
        <group key={x} position={[x, 0.92, 0]} rotation={[Math.sin(t * 1.1 + idx * Math.PI) * 0.03, 0, 0]}>
          <mesh position={[0, -0.38, 0]} castShadow>
            <capsuleGeometry args={[0.135, 0.62, 10, 16]} />
            <meshStandardMaterial color="#1e293b" roughness={0.65} />
          </mesh>
          {/* Boot */}
          <mesh position={[0, -0.8, 0.07]} castShadow>
            <boxGeometry args={[0.24, 0.17, 0.42]} />
            <meshStandardMaterial color="#b45309" roughness={0.4} metalness={0.15} />
          </mesh>
        </group>
      ))}

      {/* Upper Body Group */}
      <group position={[0, 1.38 + breath, 0]}>
        {/* Sculpted Torso Jacket */}
        <mesh castShadow>
          <capsuleGeometry args={[0.34, 0.64, 12, 24]} />
          <meshStandardMaterial color="#2563eb" roughness={0.48} metalness={0.05} />
        </mesh>

        {/* Crisp Shirt Front & Gold Tie/Lapel Accent */}
        <mesh position={[0, 0.12, 0.285]}>
          <boxGeometry args={[0.2, 0.5, 0.09]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.06, 0.33]}>
          <boxGeometry args={[0.075, 0.44, 0.04]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.3} />
        </mesh>
        {/* Belt */}
        <mesh position={[0, -0.36, 0]}>
          <cylinderGeometry args={[0.335, 0.335, 0.09, 24]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} />
        </mesh>

        {/* Articulated Left Arm (Shoulder -> Elbow -> Forearm -> Hand) */}
        <group position={[-0.44, 0.26, 0]} rotation={[lShoulderX, 0, 0.18]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.095, 0.26, 8, 14]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.48} />
          </mesh>
          <group position={[0, -0.38, 0]} rotation={[lElbowX, 0, 0]}>
            <mesh position={[0, -0.18, 0]} castShadow>
              <capsuleGeometry args={[0.085, 0.26, 8, 14]} />
              <meshStandardMaterial color="#1e40af" roughness={0.5} />
            </mesh>
            <mesh position={[0, -0.38, 0.02]} castShadow>
              <sphereGeometry args={[0.1, 14, 14]} />
              <meshStandardMaterial color="#eab696" roughness={0.45} />
            </mesh>
          </group>
        </group>

        {/* Articulated Right Arm */}
        <group position={[0.44, 0.26, 0]} rotation={[rShoulderX, 0, rShoulderZ]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.095, 0.26, 8, 14]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.48} />
          </mesh>
          <group position={[0, -0.38, 0]} rotation={[rElbowX, 0, 0]}>
            <mesh position={[0, -0.18, 0]} castShadow>
              <capsuleGeometry args={[0.085, 0.26, 8, 14]} />
              <meshStandardMaterial color="#1e40af" roughness={0.5} />
            </mesh>
            <mesh position={[0, -0.38, 0.02]} castShadow>
              <sphereGeometry args={[0.1, 14, 14]} />
              <meshStandardMaterial color="#eab696" roughness={0.45} />
            </mesh>
          </group>
        </group>

        {/* Neck */}
        <mesh position={[0, 0.56, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, 0.18, 16]} />
          <meshStandardMaterial color="#dfa584" roughness={0.45} />
        </mesh>

        {/* Head & Facial Animation */}
        <group position={[0, 0.84, 0]} rotation={[headNod, headTurn, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.33, 24, 24]} />
            <meshStandardMaterial color="#eab696" roughness={0.45} />
          </mesh>

          {/* Ears */}
          <mesh position={[-0.32, 0, 0]}>
            <sphereGeometry args={[0.065, 10, 10]} />
            <meshStandardMaterial color="#dfa584" roughness={0.5} />
          </mesh>
          <mesh position={[0.32, 0, 0]}>
            <sphereGeometry args={[0.065, 10, 10]} />
            <meshStandardMaterial color="#dfa584" roughness={0.5} />
          </mesh>

          {/* Hair Cap */}
          <mesh position={[0, 0.12, -0.05]} castShadow>
            <sphereGeometry args={[0.345, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color="#18181b" roughness={0.72} />
          </mesh>

          {/* Nose */}
          <mesh position={[0, -0.02, 0.33]}>
            <sphereGeometry args={[0.038, 10, 10]} />
            <meshStandardMaterial color="#d89774" roughness={0.5} />
          </mesh>

          {/* Eyebrows */}
          <mesh
            position={[-0.11, 0.13 + (mood === "thinking" ? 0.02 : 0), 0.29]}
            rotation={[0, 0, mood === "thinking" ? 0.16 : 0.05]}
          >
            <boxGeometry args={[0.095, 0.022, 0.03]} />
            <meshStandardMaterial color="#18181b" roughness={0.7} />
          </mesh>
          <mesh
            position={[0.11, 0.13, 0.29]}
            rotation={[0, 0, mood === "thinking" ? -0.1 : -0.05]}
          >
            <boxGeometry args={[0.095, 0.022, 0.03]} />
            <meshStandardMaterial color="#18181b" roughness={0.7} />
          </mesh>

          {/* Eyes + Slim Frame Glasses */}
          {[-0.11, 0.11].map((ex) => (
            <group key={ex} position={[ex, 0.04, 0.29]}>
              <mesh scale={[1, eyeScaleY, 1]}>
                <sphereGeometry args={[0.046, 12, 12]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.2} />
              </mesh>
              <mesh position={[0, 0, 0.034]} scale={[1, eyeScaleY, 1]}>
                <sphereGeometry args={[0.024, 10, 10]} />
                <meshStandardMaterial color="#0f172a" roughness={0.15} />
              </mesh>
              <mesh position={[0, 0, 0.04]}>
                <torusGeometry args={[0.068, 0.008, 8, 24]} />
                <meshStandardMaterial color="#f59e0b" roughness={0.28} metalness={0.4} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.045, 0.33]}>
            <boxGeometry args={[0.08, 0.012, 0.012]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.3} />
          </mesh>

          {/* Voice-Synced Animated Mouth */}
          {isSpeakingNow ? (
            <mesh position={[0, -0.115, 0.295]} scale={[1, 0.35 + speechWave * 0.9, 1]}>
              <sphereGeometry args={[0.052, 12, 12]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.6} />
            </mesh>
          ) : (
            <mesh position={[0, -0.11, 0.305]} rotation={[0.1, 0, Math.PI]}>
              <torusGeometry args={[0.052, 0.012, 8, 16, Math.PI]} />
              <meshStandardMaterial color="#9a3412" roughness={0.5} />
            </mesh>
          )}
        </group>
      </group>
    </group>
  );
};
