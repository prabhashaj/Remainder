import { motion } from "framer-motion";
import type { ReelSceneObject } from "@/lib/course-reel-schema";

/**
 * Studio-lit Picture-in-Picture instructor character inspired by DeepLearning.AI
 * short-course framing: breathes subtly, blinks naturally, and pulses warm audio
 * resonance rings while voice narration is active.
 */
export function StudioInstructorPip({
  isSpeaking,
  className = "",
}: {
  isSpeaking: boolean;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className={`pointer-events-none relative flex items-center gap-2 rounded-2xl border border-white/15 bg-zinc-950/85 p-1.5 pr-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-md ${className}`}
    >
      <div className="relative size-11 sm:size-13 shrink-0 overflow-hidden rounded-xl border border-amber-400/25 bg-gradient-to-b from-zinc-800 via-zinc-900 to-black">
        {/* Studio rim light */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(251,191,36,0.28),transparent_60%)]"
        />
        <motion.svg
          viewBox="0 0 120 120"
          className="relative z-10 h-full w-full"
          animate={isSpeaking ? { y: [0, -1.2, 0] } : { y: 0 }}
          transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
        >
          <defs>
            <linearGradient id="pipSkin" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#eab696" />
              <stop offset="60%" stopColor="#d49674" />
              <stop offset="100%" stopColor="#a96d50" />
            </linearGradient>
            <linearGradient id="pipHair" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#262328" />
              <stop offset="100%" stopColor="#121014" />
            </linearGradient>
            <linearGradient id="pipBlazer" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2d313c" />
              <stop offset="100%" stopColor="#14171f" />
            </linearGradient>
          </defs>

          {/* Shoulders / Tailored Blazer */}
          <path d="M16 120 C18 93, 36 84, 60 84 C84 84, 102 93, 104 120 Z" fill="url(#pipBlazer)" />
          {/* Crisp shirt collar */}
          <path d="M46 86 L60 105 L74 86 Z" fill="#f3f4f6" opacity="0.92" />
          <path d="M45 86 L54 102 L48 112 L39 95 Z" fill="#1e222b" />
          <path d="M75 86 L66 102 L72 112 L81 95 Z" fill="#1e222b" />

          {/* Neck + Soft Chin Shadow */}
          <rect x="52" y="70" width="16" height="20" rx="6" fill="#c18565" />
          <ellipse cx="60" cy="76" rx="9" ry="5" fill="#8e563c" opacity="0.45" />

          {/* Hair back layer */}
          <path d="M34 52 C32 30, 44 18, 60 18 C76 18, 88 30, 86 52 C85 40, 35 40, 34 52 Z" fill="url(#pipHair)" />

          {/* Ears */}
          <ellipse cx="37" cy="54" rx="4" ry="6.5" fill="#c98b6a" />
          <ellipse cx="83" cy="54" rx="4" ry="6.5" fill="#c98b6a" />

          {/* Realistic Shaded Head */}
          <path
            d="M38 45 C38 28, 82 28, 82 45 C82 65, 73 78, 60 79 C47 78, 38 65, 38 45 Z"
            fill="url(#pipSkin)"
          />

          {/* Hair Top Volume */}
          <path
            d="M36 46 C36 24, 52 17, 65 18 C78 19, 85 29, 83 45 C77 35, 67 31, 56 32 C46 33, 40 39, 36 46 Z"
            fill="url(#pipHair)"
          />

          {/* Eyebrows */}
          <path d="M44 45 Q49 42.5 55 44.5" stroke="#231c1e" strokeWidth="2.1" fill="none" strokeLinecap="round" />
          <path d="M65 44.5 Q71 42.5 76 45" stroke="#231c1e" strokeWidth="2.1" fill="none" strokeLinecap="round" />

          {/* Eyes with subtle periodic blink */}
          <motion.g
            animate={{ scaleY: [1, 1, 0.1, 1, 1] }}
            transition={{ repeat: Infinity, repeatDelay: 3.8, duration: 0.24 }}
            style={{ originY: "51px" }}
          >
            <ellipse cx="50" cy="51" rx="3.4" ry="2.5" fill="#ffffff" />
            <circle cx="50.3" cy="51" r="1.7" fill="#1e1b18" />
            <circle cx="51" cy="50.3" r="0.6" fill="#ffffff" />

            <ellipse cx="70" cy="51" rx="3.4" ry="2.5" fill="#ffffff" />
            <circle cx="70.3" cy="51" r="1.7" fill="#1e1b18" />
            <circle cx="71" cy="50.3" r="0.6" fill="#ffffff" />
          </motion.g>

          {/* Subtle Nose Bridge & Shading */}
          <path d="M60 49 L58.5 60 Q60 62 62 60" stroke="#a6694a" strokeWidth="1.6" fill="none" strokeLinecap="round" />

          {/* Mouth — animates naturally when narrating */}
          {isSpeaking ? (
            <motion.ellipse
              cx="60"
              cy="67"
              rx="5.2"
              fill="#7c3a32"
              animate={{ ry: [1.3, 3.1, 1.8, 3.4, 1.4] }}
              transition={{ repeat: Infinity, duration: 0.55 }}
            />
          ) : (
            <path d="M54 67 Q60 70.5 66 67" stroke="#8d4d42" strokeWidth="1.9" fill="none" strokeLinecap="round" />
          )}
        </motion.svg>
      </div>

      {/* Compact Studio Label + Live Equalizer Bars */}
      <div className="flex flex-col">
        <span className="text-[11px] font-semibold tracking-tight text-white/95">Remi</span>
        <div className="mt-1 flex items-end gap-0.5 h-3">
          {[0.45, 0.9, 0.65, 1, 0.55].map((h, i) => (
            <motion.span
              key={i}
              className="w-0.5 rounded-full bg-amber-400"
              animate={
                isSpeaking
                  ? { height: [`${h * 4}px`, `${h * 11}px`, `${h * 5}px`] }
                  : { height: "3px", opacity: 0.45 }
              }
              transition={
                isSpeaking
                  ? { repeat: Infinity, duration: 0.45 + i * 0.08, ease: "easeInOut" }
                  : { duration: 0.2 }
              }
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * High-craft 3D-shaded realistic physical & technical objects rendered in SVG
 * with studio gradients, metallic bevels, glass highlights, and cast shadows.
 */
export function RealisticSceneObject({
  kind = "database",
  className = "size-28 sm:size-36",
}: {
  kind?: ReelSceneObject | undefined;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: [0, -5, 0] }}
      transition={{
        opacity: { duration: 0.35 },
        scale: { duration: 0.35 },
        y: { repeat: Infinity, duration: 4.5, ease: "easeInOut" },
      }}
      className={`pointer-events-none select-none shrink-0 drop-shadow-[0_18px_28px_rgba(0,0,0,0.45)] ${className}`}
    >
      <ObjectSvg kind={kind} />
    </motion.div>
  );
}

function ObjectSvg({ kind }: { kind: ReelSceneObject }) {
  switch (kind) {
    case "database":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <defs>
            <linearGradient id="dbMetal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="35%" stopColor="#52525b" />
              <stop offset="70%" stopColor="#27272a" />
              <stop offset="100%" stopColor="#18181b" />
            </linearGradient>
            <linearGradient id="dbTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <ellipse cx="80" cy="142" rx="48" ry="8" fill="#000" opacity="0.45" />
          {/* Three stacked 3D storage platters */}
          {[96, 68, 40].map((y, i) => (
            <g key={y}>
              <path
                d={`M34 ${y} v22 c0 10 92 10 92 0 v-22 z`}
                fill="url(#dbMetal)"
                stroke="rgba(255,255,255,0.14)"
              />
              <ellipse
                cx="80"
                cy={y}
                rx="46"
                ry="12"
                fill={i === 2 ? "url(#dbTop)" : "#3f3f46"}
                stroke="rgba(255,255,255,0.28)"
              />
              <circle cx="48" cy={y + 12} r="2.6" fill="#f59e0b" />
              <rect x="55" y={y + 10.5} width="18" height="3" rx="1.5" fill="rgba(255,255,255,0.25)" />
            </g>
          ))}
        </svg>
      );

    case "server":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <defs>
            <linearGradient id="srvBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3f3f46" />
              <stop offset="100%" stopColor="#18181b" />
            </linearGradient>
          </defs>
          <ellipse cx="80" cy="144" rx="52" ry="8" fill="#000" opacity="0.45" />
          <rect x="30" y="22" width="100" height="116" rx="12" fill="url(#srvBody)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.5" />
          {[36, 66, 96].map((y, idx) => (
            <g key={y}>
              <rect x="40" y={y} width="80" height="22" rx="5" fill="#09090b" stroke="rgba(255,255,255,0.1)" />
              <circle cx="50" cy={y + 11} r="3" fill={idx === 1 ? "#34d399" : "#fbbf24"} />
              <rect x="60" y={y + 8} width="28" height="2.5" rx="1" fill="#52525b" />
              <rect x="60" y={y + 12.5} width="18" height="2.5" rx="1" fill="#3f3f46" />
              <rect x="98" y={y + 6} width="14" height="10" rx="2" fill="#18181b" stroke="#27272a" />
            </g>
          ))}
        </svg>
      );

    case "tree":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <defs>
            <radialGradient id="nodeGold" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="65%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </radialGradient>
            <radialGradient id="nodeDark" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#71717a" />
              <stop offset="100%" stopColor="#18181b" />
            </radialGradient>
          </defs>
          <path d="M80 34 L46 78 M80 34 L114 78 M46 78 L28 122 M46 78 L64 122 M114 78 L96 122 M114 78 L132 122" stroke="rgba(251,191,36,0.55)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="80" cy="34" r="15" fill="url(#nodeGold)" />
          <circle cx="46" cy="78" r="12" fill="url(#nodeDark)" stroke="#fbbf24" strokeWidth="1.5" />
          <circle cx="114" cy="78" r="12" fill="url(#nodeDark)" stroke="#fbbf24" strokeWidth="1.5" />
          {[28, 64, 96, 132].map((x) => (
            <circle key={x} cx={x} cy="122" r="9.5" fill="url(#nodeDark)" stroke="rgba(255,255,255,0.22)" />
          ))}
        </svg>
      );

    case "neural":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <defs>
            <radialGradient id="synapse" cx="35%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#78350f" />
            </radialGradient>
          </defs>
          {[42, 80, 118].map((y1) =>
            [56, 104].map((y2) => (
              <line key={`${y1}-${y2}`} x1="34" y1={y1} x2="80" y2={y2} stroke="rgba(251,191,36,0.35)" strokeWidth="2" />
            )),
          )}
          {[56, 104].map((y2) =>
            [42, 80, 118].map((y3) => (
              <line key={`b-${y2}-${y3}`} x1="80" y1={y2} x2="126" y2={y3} stroke="rgba(251,191,36,0.5)" strokeWidth="2" />
            )),
          )}
          {[42, 80, 118].map((y) => (
            <circle key={`l-${y}`} cx="34" cy={y} r="9" fill="#27272a" stroke="#fbbf24" strokeWidth="1.5" />
          ))}
          {[56, 104].map((y) => (
            <circle key={`m-${y}`} cx="80" cy={y} r="12" fill="url(#synapse)" />
          ))}
          {[42, 80, 118].map((y) => (
            <circle key={`r-${y}`} cx="126" cy={y} r="9" fill="#27272a" stroke="#34d399" strokeWidth="1.5" />
          ))}
        </svg>
      );

    case "code":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <rect x="20" y="30" width="120" height="96" rx="14" fill="#18181b" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
          <rect x="20" y="30" width="120" height="20" rx="14" fill="#27272a" />
          <circle cx="34" cy="40" r="3" fill="#f87171" />
          <circle cx="44" cy="40" r="3" fill="#fbbf24" />
          <circle cx="54" cy="40" r="3" fill="#34d399" />
          <rect x="34" y="62" width="46" height="6" rx="3" fill="#fbbf24" />
          <rect x="34" y="76" width="84" height="6" rx="3" fill="#52525b" />
          <rect x="44" y="90" width="66" height="6" rx="3" fill="#3f3f46" />
          <rect x="34" y="104" width="52" height="6" rx="3" fill="#fbbf24" opacity="0.65" />
        </svg>
      );

    case "network":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <circle cx="80" cy="80" r="46" fill="none" stroke="rgba(251,191,36,0.3)" strokeWidth="2" strokeDasharray="6 4" />
          <path d="M80 34 L38 106 L122 106 Z" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
          <circle cx="80" cy="80" r="16" fill="#f59e0b" />
          <circle cx="80" cy="34" r="11" fill="#27272a" stroke="#fbbf24" strokeWidth="2" />
          <circle cx="38" cy="106" r="11" fill="#27272a" stroke="#fbbf24" strokeWidth="2" />
          <circle cx="122" cy="106" r="11" fill="#27272a" stroke="#fbbf24" strokeWidth="2" />
        </svg>
      );

    case "scale":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <rect x="76" y="34" width="8" height="92" rx="4" fill="#d97706" />
          <ellipse cx="80" cy="130" rx="34" ry="8" fill="#3f3f46" stroke="rgba(255,255,255,0.2)" />
          <rect x="32" y="46" width="96" height="6" rx="3" fill="#fbbf24" />
          <path d="M40 52 L28 86 H52 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" />
          <ellipse cx="40" cy="88" rx="16" ry="5" fill="#52525b" stroke="#fbbf24" />
          <path d="M120 52 L108 86 H132 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" />
          <ellipse cx="120" cy="88" rx="16" ry="5" fill="#52525b" stroke="#fbbf24" />
        </svg>
      );

    case "science":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <ellipse cx="80" cy="80" rx="52" ry="20" transform="rotate(35 80 80)" fill="none" stroke="#fbbf24" strokeWidth="2.2" opacity="0.7" />
          <ellipse cx="80" cy="80" rx="52" ry="20" transform="rotate(-35 80 80)" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.2" />
          <ellipse cx="80" cy="80" rx="52" ry="20" transform="rotate(90 80 80)" fill="none" stroke="#f59e0b" strokeWidth="2" opacity="0.45" />
          <circle cx="80" cy="80" r="14" fill="#fbbf24" />
        </svg>
      );

    case "document":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <rect x="44" y="28" width="76" height="104" rx="10" fill="#27272a" stroke="rgba(255,255,255,0.18)" />
          <rect x="36" y="34" width="76" height="104" rx="10" fill="#18181b" stroke="#fbbf24" strokeOpacity="0.45" strokeWidth="1.5" />
          <rect x="48" y="52" width="38" height="6" rx="3" fill="#fbbf24" />
          <rect x="48" y="68" width="52" height="5" rx="2.5" fill="#52525b" />
          <rect x="48" y="80" width="48" height="5" rx="2.5" fill="#52525b" />
          <rect x="48" y="92" width="52" height="5" rx="2.5" fill="#3f3f46" />
          <rect x="48" y="104" width="34" height="5" rx="2.5" fill="#3f3f46" />
        </svg>
      );

    case "rocket":
      return (
        <svg viewBox="0 0 160 160" className="h-full w-full">
          <path d="M80 20 C102 42, 104 82, 94 108 H66 C56 82, 58 42, 80 20 Z" fill="#e4e4e7" stroke="#27272a" />
          <path d="M66 86 L46 110 L66 106 Z" fill="#f59e0b" />
          <path d="M94 86 L114 110 L94 106 Z" fill="#f59e0b" />
          <circle cx="80" cy="60" r="10" fill="#18181b" stroke="#fbbf24" strokeWidth="2.5" />
          <path d="M72 110 Q80 142 88 110 Z" fill="#fbbf24" />
        </svg>
      );
  }
}
