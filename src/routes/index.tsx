import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Menu,
  MousePointerClick,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { RemispaceBrand } from "@/components/brand";
import topicLessonScrollImg from "@/assets/topic-lesson-scroll.png";
import roadmapScrollImg from "@/assets/roadmap-scroll.png";
import notebookScrollImg from "@/assets/notebook-scroll.png";
import videoIntelScrollImg from "@/assets/video-intel-scroll.png";
import docIntelScrollImg from "@/assets/doc-intel-scroll.png";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Remispace — A quiet sanctuary for deep learning & structured roadmaps" },
      {
        name: "description",
        content:
          "A calm sanctuary designed for deep thinkers. Master complex subjects with structured roadmaps, mathematical notebooks, document intelligence, and Remi—your dedicated AI companion for lasting momentum.",
      },
      {
        property: "og:title",
        content: "Remispace — A quiet sanctuary for deep learning & structured roadmaps",
      },
      {
        property: "og:description",
        content:
          "A calm sanctuary designed for deep thinkers. Master complex subjects with structured roadmaps, mathematical notebooks, document intelligence, and Remi—your dedicated AI companion for lasting momentum.",
      },
    ],
  }),
  component: LandingPage,
});

const easeOutExpo = [0.16, 1, 0.3, 1] as const;

function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.7, delay, ease: easeOutExpo }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function PreviewFrame({
  label,
  maxHeightClass = "max-h-[340px] sm:max-h-[540px]",
  scrollable = true,
  children,
}: {
  label: string;
  maxHeightClass?: string;
  scrollable?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ai-glass-card rounded-2xl sm:rounded-3xl overflow-hidden backdrop-blur-xl">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-white/[0.02]">
        <div className="flex items-center gap-2.5">
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-amber-400" />
          </span>
          <span className="font-mono text-[12.5px] font-medium uppercase tracking-widest text-amber-200/80">
            {label}
          </span>
        </div>
        {scrollable && (
          <div className="flex items-center gap-1.5 text-zinc-400">
            <MousePointerClick className="size-3.5 text-amber-400/70" />
            <span className="font-mono text-[12.5px] uppercase tracking-wider">Scroll</span>
          </div>
        )}
      </div>
      <div
        className={
          scrollable
            ? `screenshot-scroll-container ${maxHeightClass} overflow-y-auto overscroll-contain bg-[#0b0b0f]`
            : "bg-[#09090c]"
        }
      >
        {children}
      </div>
    </div>
  );
}

function PrecisionList({ items }: { items: readonly string[] }) {
  return (
    <div className="space-y-3">
      {items.map((text, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, x: -12 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, delay: idx * 0.08, ease: easeOutExpo }}
          className="group flex items-baseline gap-4 border-l border-amber-500/25 pl-4 py-1.5 transition-all duration-300 hover:border-amber-400 hover:pl-5"
        >
          <span className="font-mono text-[12.5px] font-semibold tracking-wider text-amber-400/70 group-hover:text-amber-300 shrink-0 transition-colors">
            0{idx + 1}
          </span>
          <span className="text-sm text-zinc-300 leading-relaxed group-hover:text-white transition-colors">
            {text}
          </span>
        </motion.div>
      ))}
    </div>
  );
}

function LandingPage() {
  const navigate = useNavigate();
  const [scrollY, setScrollY] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleVideoMouseEnter = () => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play().catch(() => {});
    }
  };

  const handleVideoMouseLeave = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  };

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        const isMobile = window.innerWidth < 768;
        if (isMobile) {
          navigate({ to: "/conversation", search: { new: "true" }, replace: true });
        } else {
          navigate({ to: "/dashboard", replace: true });
        }
      }
    });
  }, [navigate]);

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const features = [
    {
      index: "01",
      tag: "VERIFIED SYNTHESIS",
      label: "AI Research",
      desc: "Deep multi-source research with verifiable citations, claim checks, and structured synthesis.",
    },
    {
      index: "02",
      tag: "ADAPTIVE CURRICULA",
      label: "Study Roadmaps",
      desc: "Multi-phase learning paths with milestones, interactive lessons, and daily study streaks.",
    },
    {
      index: "03",
      tag: "SYMBOLIC & CODE",
      label: "Clean Notebooks",
      desc: "Distraction-free notebooks with live LaTeX equations, code blocks, and step-by-step derivations.",
    },
    {
      index: "04",
      tag: "PERSISTENT MEMORY",
      label: "Remi Companion",
      desc: "Context-aware AI tutor with voice narration, recall quizzes, and long-term workspace memory.",
    },
    {
      index: "05",
      tag: "MULTIMODAL RAG",
      label: "Doc Intelligence",
      desc: "Upload PDFs, papers, and YouTube lectures for instant briefs, highlights, and Q&A.",
    },
  ] as const;

  const pillars = [
    {
      index: "01",
      eyebrow: "FOCUS COCKPIT",
      title: "Study Space sessions",
      desc: "Eliminate 20 open browser tabs. Access your active lesson, milestones, notes, and focus timer inside one quiet workspace.",
      bullets: [
        "15m, 25m & 45m Pomodoro and deep-work timers",
        "Next milestone launcher with automatic lesson context",
        "Integrated notebook and spaced-repetition recall",
      ],
    },
    {
      index: "02",
      eyebrow: "ACTION ORCHESTRATION",
      title: "Task orchestration",
      desc: "Turn intimidating subjects into clear daily execution. Schedule roadmap lessons as tasks with priorities and due dates.",
      bullets: [
        "One-click task creation from roadmap milestones",
        "Priority tiers, due dates, and today/upcoming filters",
        "Direct timer launch from any task row",
      ],
    },
    {
      index: "03",
      eyebrow: "MILESTONE PROGRESS",
      title: "Goals & Milestones",
      desc: "Define long-term mastery ambitions and break them into measurable milestones synced automatically with your roadmaps.",
      bullets: [
        "Academic and skill mastery goals with target dates",
        "Hierarchical milestone checklists and progress bars",
        "Automatic goal sync as roadmap items complete",
      ],
    },
  ] as const;

  return (
    <div className="landing-root min-h-screen bg-[#09090c] text-[#f4f4f5] overflow-x-hidden selection:bg-amber-500/30 font-sans">
      {/* ── Navbar ── */}
      <nav
        className={`fixed top-0 w-full z-50 transition-all duration-500 ${
          scrollY > 40 || mobileMenuOpen
            ? "bg-[#09090c]/88 backdrop-blur-2xl border-b border-white/[0.08] shadow-2xl shadow-black/50"
            : "bg-transparent"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 hover:opacity-90 transition-opacity shrink-0">
            <RemispaceBrand size="md" className="text-white" />
          </Link>

          <div className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
            <a href="#features" className="hover:text-amber-300 transition-colors">
              Features
            </a>
            <a href="#roadmaps" className="hover:text-amber-300 transition-colors">
              Roadmaps
            </a>
            <a href="#notebooks" className="hover:text-amber-300 transition-colors">
              Notebooks
            </a>
            <a href="#doc-intelligence" className="hover:text-amber-300 transition-colors">
              Doc Intelligence
            </a>
            <a href="#tasks-goals" className="hover:text-amber-300 transition-colors">
              Tasks & Goals
            </a>
            <a href="#pricing" className="hover:text-amber-300 transition-colors">
              Pricing
            </a>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/auth"
              search={{ mode: "signin" }}
              className="hidden sm:inline-flex text-xs sm:text-sm font-medium text-zinc-300 hover:text-white transition-all px-3.5 py-2 hover:bg-white/[0.06] rounded-xl"
            >
              Sign in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="btn-shimmer text-xs sm:text-sm font-bold bg-amber-400 hover:bg-amber-300 text-zinc-950 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl shadow-md transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0.5 whitespace-nowrap"
            >
              <span className="sm:hidden">Get Started</span>
              <span className="hidden sm:inline">Get Started Free</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              className="md:hidden flex size-9 items-center justify-center rounded-xl border border-white/[0.1] bg-[#121218] text-amber-200 hover:text-white transition-colors"
            >
              {mobileMenuOpen ? <X className="size-4.5" /> : <Menu className="size-4.5" />}
            </button>
          </div>
        </div>

        {/* Mobile Slide-down Navigation Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/[0.08] bg-[#09090c]/95 backdrop-blur-2xl px-4 py-4 space-y-1 animate-in fade-in slide-in-from-top-2 duration-150">
            {[
              { href: "#features", label: "Features" },
              { href: "#roadmaps", label: "Roadmaps" },
              { href: "#notebooks", label: "Notebooks" },
              { href: "#doc-intelligence", label: "Doc Intelligence" },
              { href: "#tasks-goals", label: "Tasks & Goals" },
              { href: "#pricing", label: "Pricing" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-zinc-200 hover:bg-amber-500/10 hover:text-amber-300 transition-colors"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2 border-t border-white/[0.08] flex gap-2">
              <Link
                to="/auth"
                search={{ mode: "signin" }}
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 rounded-xl border border-white/[0.12] bg-[#14141b] py-2.5 text-center text-xs font-semibold text-amber-100"
              >
                Sign in
              </Link>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 rounded-xl bg-amber-400 py-2.5 text-center text-xs font-bold text-zinc-950"
              >
                Create Free Account
              </Link>
            </div>
          </div>
        )}
      </nav>

      {/* ── Hero Section ── */}
      <section className="relative pt-28 sm:pt-40 pb-12 sm:pb-16 overflow-hidden">
        <div className="absolute inset-0 hero-grid-pattern opacity-70 pointer-events-none [mask-image:radial-gradient(ellipse_65%_55%_at_50%_30%,#000_65%,transparent_100%)]" />
        <div className="orb orb-primary w-[760px] h-[760px] -top-56 -right-56 animate-float" />
        <div
          className="orb orb-secondary w-[580px] h-[580px] bottom-0 -left-40 animate-float"
          style={{ animationDelay: "2s" }}
        />
        <div
          className="orb w-[520px] h-[520px] top-12 left-1/2 -translate-x-1/2 animate-float pointer-events-none"
          style={{
            background:
              "radial-gradient(circle, rgba(245, 158, 11, 0.16) 0%, rgba(217, 119, 6, 0.06) 55%, transparent 75%)",
            animationDelay: "1s",
          }}
        />

        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 text-center">
          <h1 className="animate-hero-in text-3xl sm:text-6xl md:text-7xl lg:text-[6.5625rem] font-bold tracking-tight mb-5 sm:mb-7 leading-[1.08] font-display text-white">
            Master complex subjects <br className="hidden sm:block" />
            <span className="text-gradient">10x deeper</span> with{" "}
            <span className="relative inline-block">
              Remispace
              <svg
                aria-hidden="true"
                viewBox="0 0 220 20"
                fill="none"
                preserveAspectRatio="none"
                className="pointer-events-none absolute -bottom-2 left-0 w-full h-3.5 sm:h-4.5 overflow-visible"
              >
                <path
                  d="M3 13C48 4 132 3 217 11"
                  pathLength={220}
                  stroke="url(#remispace-pencil-grad)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  className="landing-underline-draw"
                />
                <path
                  d="M14 16C74 9 154 9 208 14"
                  pathLength={220}
                  stroke="url(#remispace-pencil-grad)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeOpacity="0.65"
                  className="landing-underline-draw-secondary"
                />
                <defs>
                  <linearGradient
                    id="remispace-pencil-grad"
                    x1="0"
                    y1="0"
                    x2="220"
                    y2="0"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="50%" stopColor="#fbbf24" />
                    <stop offset="100%" stopColor="#d97706" />
                  </linearGradient>
                </defs>
              </svg>
            </span>
          </h1>

          <p className="animate-hero-in-delay-1 text-sm sm:text-xl text-zinc-300/90 max-w-2xl mx-auto mb-8 sm:mb-10 leading-relaxed font-sans font-normal">
            Transform intimidating topics, research papers, and lectures into structured mastery roadmaps,
            mathematical notebooks, and active-recall sessions with Remi.
          </p>

          <div className="animate-hero-in-delay-2 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mb-10 sm:mb-16">
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="btn-shimmer group w-full sm:w-auto flex items-center justify-center gap-2.5 px-7 sm:px-9 py-3.5 sm:py-4 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold rounded-2xl shadow-xl shadow-amber-950/40 transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0.5 text-sm sm:text-base"
            >
              Start learning free
              <ArrowRight className="size-4.5 group-hover:translate-x-1 transition-transform duration-200" />
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signin" }}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-7 sm:px-9 py-3.5 sm:py-4 border border-white/[0.12] hover:border-amber-400/50 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] backdrop-blur-md transition-all duration-200 text-sm sm:text-base font-semibold text-zinc-100 hover:text-white shadow-md hover:-translate-y-0.5 active:translate-y-0.5"
            >
              Sign in to workspace
            </Link>
          </div>
        </div>

        {/* Scroll indicator */}
        <div className="flex justify-center mt-6 mb-8 animate-hero-in-delay-3">
          <a
            href="#demo-video"
            className="flex flex-col items-center gap-2 text-amber-400/60 hover:text-amber-300 transition-colors"
          >
            <span className="font-mono text-[12.5px] font-medium tracking-[0.25em] uppercase">
              Explore workspace
            </span>
            <ChevronDown className="size-4 animate-bounce" />
          </a>
        </div>

        {/* ── Demo Video ── */}
        <motion.div
          id="demo-video"
          initial={{ opacity: 0, y: 28, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.85, delay: 0.35, ease: easeOutExpo }}
          className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 mb-6"
          onMouseEnter={handleVideoMouseEnter}
          onMouseLeave={handleVideoMouseLeave}
        >
          <div className="landing-hero-glow rounded-2xl sm:rounded-3xl cursor-pointer">
            <PreviewFrame label="WORKSPACE · INTERACTIVE PREVIEW" scrollable={false}>
              <div className="relative aspect-video w-full overflow-hidden flex items-center justify-center">
                <video
                  ref={videoRef}
                  src="/demo-preview.mp4"
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover block"
                />
              </div>
            </PreviewFrame>
          </div>
        </motion.div>
      </section>

      {/* ── Study Space & AI Research ── */}
      <section id="studyspace" className="py-16 sm:py-28 relative">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-amber-500/[0.025] to-transparent pointer-events-none" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-12 sm:mb-16">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              SYNTHESIS ENGINE
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              Ask anything, get <span className="text-gradient">complete structured clarity</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Every topic produces a complete synthesized lesson: executive summaries, step-by-step
              derivations, real-world analogies, and verified source citations.
            </p>
          </Reveal>

          <Reveal delay={0.1} className="max-w-4xl mx-auto">
            <PreviewFrame
              label="AI LESSON SYNTHESIZER"
              maxHeightClass="max-h-[360px] sm:max-h-[580px]"
            >
              <img
                src={topicLessonScrollImg}
                alt="Remispace Study Space and AI Lesson Synthesizer"
                className="w-full h-auto block"
                loading="lazy"
              />
            </PreviewFrame>
          </Reveal>
        </div>
      </section>

      {/* ── Features Overview (Bento Grid) ── */}
      <section id="features" className="py-16 sm:py-28 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-12 sm:mb-16">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              CORE CAPABILITIES
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              Five integrated engines for <span className="text-gradient">deep mastery</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Structured roadmaps, multi-source research, mathematical notebooks, and context-aware AI
              coaching in one unified workspace.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-5 max-w-7xl mx-auto">
            {features.map((f, i) => (
              <motion.div
                key={f.index}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.5, delay: i * 0.06, ease: easeOutExpo }}
                whileHover={{ y: -4 }}
                className="ai-glass-card group rounded-2xl p-6 flex flex-col justify-between cursor-default"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b border-white/[0.07]">
                    <span className="font-mono text-[12.5px] font-semibold tracking-widest text-amber-400/85">
                      {f.index}
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 group-hover:text-amber-300/80 transition-colors">
                      {f.tag}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold mb-2.5 tracking-tight text-white group-hover:text-amber-200 transition-colors">
                    {f.label}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed group-hover:text-zinc-300 transition-colors">
                    {f.desc}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Learning Modes: Roadmaps & Notebooks ── */}
      <section id="roadmaps" className="py-16 sm:py-28 relative">
        <div className="orb orb-primary w-[480px] h-[480px] top-1/3 -left-40 animate-float" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-14 sm:mb-20">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              STRUCTURED LEARNING
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              Structured <span className="text-gradient">learning journeys</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-xl mx-auto">
              From adaptive curricula with milestones to live mathematical computing notebooks.
            </p>
          </Reveal>

          {/* Mode 1: Roadmaps */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center mb-16 sm:mb-28">
            <Reveal className="order-2 lg:order-1">
              <PreviewFrame
                label="MASTERY ROADMAP"
                maxHeightClass="max-h-[340px] sm:max-h-[500px]"
              >
                <img
                  src={roadmapScrollImg}
                  alt="Remispace Structured Learning Roadmap"
                  className="w-full h-auto block"
                  loading="lazy"
                />
              </PreviewFrame>
            </Reveal>

            <Reveal delay={0.08} className="order-1 lg:order-2">
              <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.2em] text-amber-400/80 block mb-3">
                01 · CURRICULUM ENGINE
              </span>
              <h3 className="text-2xl sm:text-4xl font-bold tracking-tight mb-5 font-display text-white">
                Step-by-step paths for <span className="text-gradient">subject mastery</span>
              </h3>
              <p className="text-zinc-300 leading-relaxed mb-8 text-sm sm:text-base">
                Enter any subject—Quantum Physics, Distributed Systems, Linear Algebra—and Remispace builds a
                phased curriculum with topics, lesson notes, and checkpoint verification.
              </p>
              <PrecisionList
                items={[
                  "Curriculum generation decomposed into phases and sub-topics",
                  "In-depth synthesized lesson notes per milestone",
                  "Adaptive quizzes and spaced-repetition flashcards",
                  "Real-time mastery progress and streak tracking",
                ]}
              />
            </Reveal>
          </div>

          {/* Mode 2: Clean Notebook Generation */}
          <div id="notebooks" className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
            <Reveal>
              <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.2em] text-amber-400/80 block mb-3">
                02 · MATHEMATICAL NOTEBOOKS
              </span>
              <h3 className="text-2xl sm:text-4xl font-bold tracking-tight mb-5 font-display text-white">
                Clean <span className="text-gradient">Notebook generation</span>
              </h3>
              <p className="text-zinc-300 leading-relaxed mb-8 text-sm sm:text-base">
                Generate structured study notebooks with clear LaTeX equations, conceptual derivations,
                syntax-highlighted code blocks, and distraction-free reading modes.
              </p>
              <PrecisionList
                items={[
                  "Automated generation of structured, block-based study notebooks",
                  "Crisp KaTeX mathematical notation and formula rendering",
                  "Syntax-highlighted code blocks and algorithmic derivations",
                  "Full-screen reader with adjustable width and auto-save",
                ]}
              />
            </Reveal>

            <Reveal delay={0.08}>
              <PreviewFrame
                label="MATHEMATICAL NOTEBOOK"
                maxHeightClass="max-h-[340px] sm:max-h-[500px]"
              >
                <img
                  src={notebookScrollImg}
                  alt="Remispace Clean Study Notebook with LaTeX and live equations"
                  className="w-full h-auto block"
                  loading="lazy"
                />
              </PreviewFrame>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── Document & Video Intelligence ── */}
      <section id="doc-intelligence" className="py-16 sm:py-28 relative">
        <div
          className="orb orb-secondary w-[480px] h-[480px] top-1/4 -right-40 animate-float"
          style={{ animationDelay: "1.5s" }}
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-14 sm:mb-20">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              MULTIMODAL INTELLIGENCE
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              Turn documents & videos into <span className="text-gradient">deep knowledge</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Upload research papers, technical PDFs, or paste YouTube lecture links. Get executive briefs,
              timestamped transcripts, in-line highlights, and grounded AI dialogue.
            </p>
          </Reveal>

          {/* Mode 1: Technical Papers & PDFs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center mb-16 sm:mb-28">
            <Reveal>
              <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.2em] text-amber-400/80 block mb-3">
                03 · DOCUMENT RAG
              </span>
              <h3 className="text-2xl sm:text-4xl font-bold tracking-tight mb-5 font-display text-white">
                Synthesize <span className="text-gradient">research papers & PDFs</span>
              </h3>
              <p className="text-zinc-300 leading-relaxed mb-8 text-sm sm:text-base">
                Upload complex whitepapers, textbooks, and technical documents. Extract an executive
                brief, highlight key passages inline, and ask questions grounded directly in the text.
              </p>
              <PrecisionList
                items={[
                  'Instant "Before You Commit" executive briefs & takeaways',
                  "Inline PDF reader with persistent passage highlights",
                  "Sentence-level RAG Q&A grounded in your uploaded material",
                  "Generate study notes and review material directly from sources",
                ]}
              />
            </Reveal>

            <Reveal delay={0.08}>
              <PreviewFrame
                label="DOCUMENT INTELLIGENCE"
                maxHeightClass="max-h-[340px] sm:max-h-[540px]"
              >
                <img
                  src={docIntelScrollImg}
                  alt="Remispace Document Intelligence with paper synthesis and highlights"
                  className="w-full h-auto block"
                  loading="lazy"
                />
              </PreviewFrame>
            </Reveal>
          </div>

          {/* Mode 2: YouTube Video Intelligence */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
            <Reveal className="order-2 lg:order-1">
              <PreviewFrame
                label="VIDEO INTELLIGENCE"
                maxHeightClass="max-h-[340px] sm:max-h-[540px]"
              >
                <img
                  src={videoIntelScrollImg}
                  alt="Remispace Video Intelligence with timestamped transcripts and notes"
                  className="w-full h-auto block"
                  loading="lazy"
                />
              </PreviewFrame>
            </Reveal>

            <Reveal delay={0.08} className="order-1 lg:order-2">
              <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.2em] text-amber-400/80 block mb-3">
                04 · LECTURE TRANSCRIPTS
              </span>
              <h3 className="text-2xl sm:text-4xl font-bold tracking-tight mb-5 font-display text-white">
                Timestamped <span className="text-gradient">video notes & transcripts</span>
              </h3>
              <p className="text-zinc-300 leading-relaxed mb-8 text-sm sm:text-base">
                Paste any YouTube lecture, conference talk, or tutorial. Remispace extracts transcripts,
                generates conceptual briefs, pins timestamped notes, and converts lectures into notebooks.
              </p>
              <PrecisionList
                items={[
                  "Automatic transcript extraction with timestamp sync",
                  "One-click structured notebook generation from lectures",
                  "Pin timestamped annotations while watching inline",
                  "Ask Remi to clarify any concept from the video transcript",
                ]}
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── Study Space, Tasks & Goals ── */}
      <section id="tasks-goals" className="py-16 sm:py-28 relative">
        <div className="orb orb-primary w-[520px] h-[520px] top-10 -left-40 animate-float" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-14 sm:mb-20">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              EXECUTION SYSTEM
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              A focused sanctuary for <span className="text-gradient">study, tasks & goals</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Zero clutter, steady momentum. Turn roadmap milestones into daily tasks, launch deep focus
              sessions, and track long-term mastery goals.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 max-w-6xl mx-auto">
            {pillars.map((pillar, idx) => (
              <motion.div
                key={pillar.index}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.55, delay: idx * 0.08, ease: easeOutExpo }}
                whileHover={{ y: -5 }}
                className="ai-glass-card rounded-3xl p-7 sm:p-8 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 mb-6 border-b border-white/[0.07]">
                    <span className="font-mono text-[12.5px] font-bold tracking-widest text-amber-400">
                      {pillar.index}
                    </span>
                    <span className="font-mono text-[11.5px] font-semibold uppercase tracking-widest text-amber-300/75">
                      {pillar.eyebrow}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-white mb-3.5 font-display tracking-tight leading-snug">
                    {pillar.title}
                  </h3>
                  <p className="text-zinc-300 text-sm leading-relaxed mb-6">{pillar.desc}</p>
                </div>

                <ul className="space-y-2.5 text-xs text-zinc-300 pt-5 border-t border-white/[0.07]">
                  {pillar.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5">
                      <Check className="size-3.5 text-amber-400 shrink-0 mt-1" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing & Payments Section ── */}
      <section id="pricing" className="py-16 sm:py-28 relative">
        <div
          className="orb orb-primary w-[480px] h-[480px] top-1/4 -right-40 animate-float"
          style={{ animationDelay: "1.5s" }}
        />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 relative z-10">
          <Reveal className="text-center mb-14 sm:mb-16">
            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.22em] text-amber-400/80 block mb-3">
              TRANSPARENT PLANS
            </span>
            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-5 font-display text-white">
              Invest in your <span className="text-gradient">deep mastery</span>
            </h2>
            <p className="text-zinc-300 text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
              Start completely free, then upgrade to Pro for unlimited AI reasoning, expanded roadmaps,
              and larger document processing.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 items-stretch">
            {/* Free Tier */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.5, ease: easeOutExpo }}
              whileHover={{ y: -4 }}
              className="ai-glass-card rounded-3xl p-7 sm:p-8 flex flex-col justify-between"
            >
              <div>
                <h3 className="text-xl font-bold text-white mb-1 font-display">Free Explorer</h3>
                <p className="text-xs text-zinc-400 mb-6">For casual study and learning exploration.</p>
                <div className="flex items-baseline gap-1 mb-8">
                  <span className="text-4xl font-extrabold text-white">₹0</span>
                  <span className="text-sm font-medium text-zinc-400">/ forever</span>
                </div>
                <ul className="space-y-3 text-sm text-zinc-300 mb-8">
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>20 daily messages with Remi AI</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>2 Structured Roadmaps per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>5 Clean Notebooks per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>2 Deep Research per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>15MB Document upload limit</span>
                  </li>
                </ul>
              </div>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="w-full py-3.5 px-4 rounded-2xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] hover:border-amber-400/50 text-zinc-100 hover:text-white font-bold text-sm text-center transition-all duration-200"
              >
                Get Started Free
              </Link>
            </motion.div>

            {/* Weekly Pro Tier */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.5, delay: 0.08, ease: easeOutExpo }}
              whileHover={{ y: -5 }}
              className="relative rounded-3xl border border-amber-400/60 bg-gradient-to-b from-[#1a150b]/95 to-[#100e0a]/95 p-7 sm:p-8 flex flex-col justify-between backdrop-blur-2xl shadow-2xl shadow-amber-950/50 transition-all duration-300 hover:border-amber-300"
            >
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-3.5 py-1 text-[13.75px] font-extrabold uppercase tracking-wider text-zinc-950 shadow-md">
                Most Popular
              </div>
              <div>
                <h3 className="text-xl font-bold text-white mb-1 font-display">Weekly Pro</h3>
                <p className="text-xs text-amber-200/75 mb-6">Ideal for focused study sprints & exam prep.</p>
                <div className="flex items-baseline gap-1 mb-8">
                  <span className="text-4xl font-extrabold text-white">₹99</span>
                  <span className="text-sm font-medium text-amber-200/75">/ week</span>
                </div>
                <ul className="space-y-3 text-sm text-zinc-200 mb-8">
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span className="font-semibold text-white">Unlimited messages with Remi AI</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>10 Structured Roadmaps per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>15 Clean Notebooks per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span className="font-semibold text-amber-300">5 Deep Research per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>50MB Document & paper uploads</span>
                  </li>
                </ul>
              </div>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="btn-shimmer w-full py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-sm font-extrabold text-center shadow-lg transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0.5"
              >
                Upgrade to Weekly Pro
              </Link>
            </motion.div>

            {/* Monthly Pro Tier */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.5, delay: 0.16, ease: easeOutExpo }}
              whileHover={{ y: -4 }}
              className="ai-glass-card rounded-3xl p-7 sm:p-8 flex flex-col justify-between"
            >
              <div>
                <div className="inline-flex items-center rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 font-mono text-[12.5px] font-bold text-amber-300 uppercase tracking-wider mb-2">
                  Monthly Plan
                </div>
                <h3 className="text-xl font-bold text-white mb-1 font-display">Monthly Pro</h3>
                <p className="text-xs text-zinc-400 mb-6">For continuous semester mastery & deep thinkers.</p>
                <div className="flex items-baseline gap-1 mb-8">
                  <span className="text-4xl font-extrabold text-white">₹399</span>
                  <span className="text-sm font-medium text-zinc-400">/ month</span>
                </div>
                <ul className="space-y-3 text-sm text-zinc-300 mb-8">
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span className="font-semibold text-white">Unlimited messages with Remi AI</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>10 Structured Roadmaps per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>15 Clean Notebooks per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span className="font-semibold text-amber-300">5 Deep Research per week</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="size-4 text-amber-400 shrink-0" />
                    <span>50MB Document & paper uploads</span>
                  </li>
                </ul>
              </div>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="w-full py-3.5 px-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-white font-bold text-sm text-center transition-all duration-200"
              >
                Upgrade to Monthly Pro
              </Link>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Final CTA Section ── */}
      <section id="cta" className="py-16 sm:py-28 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-t from-amber-500/[0.05] via-transparent to-transparent pointer-events-none" />
        <Reveal className="max-w-3xl mx-auto px-4 sm:px-6 text-center relative z-10">
          <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-6 font-display text-white">
            Build lasting mastery with <span className="text-gradient">Remispace</span>
          </h2>
          <p className="text-zinc-300 text-base sm:text-xl mb-10 max-w-xl mx-auto leading-relaxed">
            Create structured roadmaps, synthesize research papers, write mathematical notes, and study with
            Remi today.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="btn-shimmer group w-full sm:w-auto flex items-center justify-center gap-2.5 px-8 sm:px-10 py-4 sm:py-5 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold rounded-2xl shadow-xl transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0.5 text-base sm:text-lg"
            >
              Get started free
              <ArrowRight className="size-5 group-hover:translate-x-1 transition-transform duration-200" />
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signin" }}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-4 sm:py-5 border border-white/[0.12] hover:border-amber-400/50 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] transition-all duration-200 text-sm sm:text-base font-semibold text-zinc-100 hover:text-white"
            >
              Sign in to your account
            </Link>
          </div>
        </Reveal>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-white/[0.08] py-12 bg-[#070709]">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <Link to="/" className="hover:opacity-90 transition-opacity">
                <RemispaceBrand size="md" className="text-white" />
              </Link>
              <span className="text-xs text-zinc-400 ml-2 hidden sm:inline">
                A quiet sanctuary for deep learning & structured roadmaps
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-400">
              <a href="#features" className="hover:text-white transition-colors">
                Features
              </a>
              <a href="#roadmaps" className="hover:text-white transition-colors">
                Roadmaps
              </a>
              <a href="#notebooks" className="hover:text-white transition-colors">
                Notebooks
              </a>
              <a href="#doc-intelligence" className="hover:text-white transition-colors">
                Doc Intelligence
              </a>
              <a href="#tasks-goals" className="hover:text-white transition-colors">
                Tasks & Goals
              </a>
              <a href="#pricing" className="hover:text-white transition-colors">
                Pricing
              </a>
              <Link to="/auth" search={{ mode: "signin" }} className="hover:text-white transition-colors">
                Sign in
              </Link>
            </div>
            <p className="text-xs text-zinc-500">
              &copy; {new Date().getFullYear()} Remispace. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
