import { describe, expect, test } from "bun:test";

import {
  analyzePromptIntent,
  assessRoadmapPromptReadiness,
  isGenericPlaceholderTopic,
} from "../src/lib/agent-guardrails";
import { isCleanTopicImageUrl } from "../src/lib/tavily.server";
import {
  buildLevelTransitionDirectives,
  normalizeDifficultyLevel,
} from "../src/lib/agents/planner.server";
import {
  buildBrowserTimedVideoProps,
  extractReelJson,
  normalizeStudioVideoProps,
} from "../src/lib/course-reel-schema";
import {
  classifyExploreKind,
  cleanResourceTitle,
  curateExploreResources,
  isVerifiedExploreUrl,
} from "../src/lib/explore-resources";
import {
  findChunkTokenSpan,
  resolveWordDomIndex,
  tokenizeWords,
} from "../src/lib/speech-highlight";
import { chunkText } from "../src/lib/speech-service";

describe("course-reel-schema (Topic-Adaptive Motion Studio)", () => {
  test("extractReelJson parses fenced JSON cleanly", () => {
    const raw = `\`\`\`json\n{"title":"K-Means Clustering","subtitle":"Find natural groups","scenes":[{"id":"s1","kind":"particle_clustering","headline":"Grouping Shoppers","clusterNames":["VIP","Regular","New"],"narration":"Imagine grouping shoppers without labels."},{"id":"s2","kind":"cycle_feedback","headline":"Assign & Update","narration":"Each point moves toward its nearest center."},{"id":"s3","kind":"curve_landscape","headline":"Lower Variance","curveShape":"valley","narration":"Repeat until cluster centers stabilize."}]}\n\`\`\``;
    const parsed = extractReelJson(raw) as { title?: string };
    expect(parsed.title).toBe("K-Means Clustering");
  });

  test("normalizeStudioVideoProps builds timelines, captions, and aligns actionBeats", () => {
    const normalized = normalizeStudioVideoProps({
      title: "Gradient Descent Intuition",
      subtitle: "Follow the steepest downhill slope",
      scenes: [
        {
          id: "s1",
          kind: "curve_landscape",
          headline: "The Foggy Valley",
          curveShape: "valley",
          axisX: "Weights",
          axisY: "Loss",
          narration:
            "Imagine standing blindfolded on a foggy hill trying to reach the lowest valley.",
          actionBeats: [
            { cuePhrase: "foggy hill", action: "focus", label: "Local Slope" },
            { cuePhrase: "lowest valley", action: "pulse", label: "Global Minimum" },
          ],
        },
        {
          id: "s2",
          kind: "split_contrast",
          headline: "Tiny vs Balanced Steps",
          leftLabel: "Tiny Step",
          rightLabel: "Balanced Step",
          narration: "Compare steady descent against slow crawling updates.",
        },
        {
          id: "s3",
          kind: "cycle_feedback",
          headline: "Repeat Until Stable",
          diagramNodes: [
            { id: "c1", label: "Measure Slope" },
            { id: "c2", label: "Step Down" },
            { id: "c3", label: "Check Loss" },
          ],
          narration: "Loop cleanly until reaching the floor.",
        },
      ],
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.scenes.length).toBe(3);
    expect((normalized?.captions.length ?? 0) > 15).toBe(true);
    expect((normalized?.scenes[0]?.actionBeats[0]?.cueMs ?? 0) > 0).toBe(true);
  });

  test("buildBrowserTimedVideoProps produces sequential non-overlapping scene windows", () => {
    const timed = buildBrowserTimedVideoProps({
      title: "Test",
      subtitle: "Test sub",
      topic: "CS",
      totalDurationMs: 0,
      captions: [],
      scenes: [
        {
          id: "1",
          kind: "particle_clustering",
          chapterTitle: "Intro",
          headline: "One",
          subheadline: "",
          narration: "First short spoken scene.",
          transitionStyle: "slide",
          accentHue: "gold",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
        {
          id: "2",
          kind: "network_attention",
          chapterTitle: "Flow",
          headline: "Two",
          subheadline: "",
          narration: "Second short spoken scene.",
          transitionStyle: "wipe",
          accentHue: "cyan",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
        {
          id: "3",
          kind: "anatomy_layers",
          chapterTitle: "End",
          headline: "Three",
          subheadline: "",
          narration: "Third short spoken scene.",
          transitionStyle: "zoom",
          accentHue: "emerald",
          actionBeats: [],
          startMs: 0,
          durationMs: 0,
        },
      ],
    });

    expect(timed.scenes[1]?.startMs).toBe(timed.scenes[0]?.durationMs);
    expect(timed.totalDurationMs).toBe(
      (timed.scenes[0]?.durationMs ?? 0) +
        (timed.scenes[1]?.durationMs ?? 0) +
        (timed.scenes[2]?.durationMs ?? 0),
    );
  });

  test("normalizeStudioVideoProps tolerates null optional fields and variant LLM verbs", () => {
    const normalized = normalizeStudioVideoProps({
      title: "B-Trees vs LSM Trees",
      subtitle: "Compare random writes and sequential merges",
      scenes: [
        {
          id: "s1",
          kind: "clustering",
          headline: "Grouping Keys",
          clusterNames: ["Memtable", "SSTable", "Compacted"],
          curveShape: null,
          links: null,
          layers: null,
          milestones: null,
          narration: "Incoming writes land in sorted groups first.",
          actionBeats: [{ cuePhrase: "sorted groups", action: "highlight", label: "Buffer" }],
        },
        {
          id: "s2",
          kind: "split-contrast",
          headline: "Random vs Sequential IO",
          leftLabel: "B-Tree Page Splits",
          rightLabel: "LSM Append Stream",
          clusterNames: null,
          narration: "Compare scattered disk writes against sequential appends.",
        },
        {
          id: "s3",
          kind: "anatomy_layers",
          headline: "Storage Stack",
          layers: ["Write-Ahead Log", { title: "Memtable", detail: "In-memory sorted index" }],
          narration: "Each storage tier serves a distinct speed guarantee.",
        },
      ],
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.scenes[0]?.kind).toBe("particle_clustering");
    expect(normalized?.scenes[0]?.clusterNames).toEqual(["Memtable", "SSTable", "Compacted"]);
    expect(normalized?.scenes[0]?.actionBeats[0]?.action).toBe("focus");
    expect(normalized?.scenes[1]?.kind).toBe("split_contrast");
    expect(normalized?.scenes[2]?.kind).toBe("anatomy_layers");
    expect(normalized?.scenes[2]?.layers?.length).toBe(2);
  });
});

describe("speech-service chunkText", () => {
  test("packs consecutive short sentences together up to maxChunkLength", () => {
    const text = "First short point. Second short point. Third short point. Fourth short point.";
    const chunks = chunkText(text, 280);
    expect(chunks.length).toBe(1);
    expect(chunks[0]).toContain("First short point.");
    expect(chunks[0]).toContain("Fourth short point.");
  });
});

describe("speech-highlight", () => {
  test("findChunkTokenSpan locates chunk forward monotonically across repeated phrases", () => {
    const domWords = tokenizeWords(
      "Neural networks learn representations. Deep learning builds layers. Neural networks learn patterns quickly.",
    ).map((t) => t.word);
    const secondChunkTokens = tokenizeWords("Neural networks learn patterns quickly.");
    const secondChunkWords = secondChunkTokens.map((t) => t.word);

    const span = findChunkTokenSpan(domWords, secondChunkWords, 6);
    expect(span).not.toBeNull();
    expect(span?.startTokenIdx).toBe(8);
    expect(span?.endTokenIdx).toBe(12);

    const wordIdx = resolveWordDomIndex(secondChunkTokens, span!, {
      charIndex: 16,
      charLength: 5,
    });
    expect(wordIdx).toBe(10);
  });
});

describe("explore-resources curation", () => {
  test("classifyExploreKind separates docs, papers, interactive labs, guides, and videos", () => {
    expect(classifyExploreKind("https://arxiv.org/abs/1706.03762", "Attention Is All You Need")).toBe("paper");
    expect(classifyExploreKind("https://scikit-learn.org/stable/modules/clustering.html", "Clustering Docs")).toBe("docs");
    expect(classifyExploreKind("https://distill.pub/2017/momentum/", "Why Momentum Really Works")).toBe("interactive");
    expect(classifyExploreKind("https://realpython.com/k-means-clustering-python/", "K-Means Guide")).toBe("guide");
    expect(classifyExploreKind("https://www.youtube.com/watch?v=12345", "Video")).toBe("video");
  });

  test("curateExploreResources deduplicates URLs, filters noisy blogs, caps at 3 verified sources, and prioritizes papers", () => {
    expect(isVerifiedExploreUrl("https://arxiv.org/abs/2305.10601")).toBe(true);
    expect(isVerifiedExploreUrl("https://lilianweng.github.io/posts/2023-06-23-agent/")).toBe(true);
    expect(isVerifiedExploreUrl("https://klu.ai/glossary/tree-of-thought")).toBe(false);
    expect(isVerifiedExploreUrl("https://medium.com/@user/post")).toBe(false);

    const curated = curateExploreResources([
      { title: "Vid", url: "https://www.youtube.com/watch?v=abc", content: "Video" },
      { title: "SEO Blog", url: "https://klu.ai/glossary/tree-of-thought", content: "Glossary" },
      { title: "Random Notes", url: "https://notes.randomuser.dev/tot", content: "Personal note" },
      { title: "Docs 1", url: "https://docs.python.org/3/a", content: "First doc" },
      { title: "Docs 1 Dup", url: "https://docs.python.org/3/a/", content: "Duplicate trail slash" },
      { title: "Docs 2", url: "https://docs.python.org/3/b", content: "Same domain skipped" },
      { title: "Agent Survey", url: "https://lilianweng.github.io/posts/2023-06-23-agent/", content: "Authoritative overview" },
      { title: "Martinfowler", url: "https://martinfowler.com/articles/patterns.html", content: "Architecture" },
      { title: "Tree of Thoughts Paper", url: "https://arxiv.org/abs/2305.10601", content: "Yao et al." },
    ]);

    expect(curated.length).toBe(3);
    expect(curated.map((r) => r.title)).toEqual(["Tree of Thoughts Paper", "Docs 1", "Agent Survey"]);
    expect(curated[0]?.kind).toBe("paper");
  });

  test("cleanResourceTitle strips emojis, markdown headings, and expands bare brand titles", () => {
    expect(
      cleanResourceTitle("🧠 ## ML/DL Interview Series — K-Means", "https://example.com/a", "example.com"),
    ).toBe("ML/DL Interview Series — K-Means");

    expect(
      cleanResourceTitle(
        "Medium",
        "https://medium.com/@author/k-means-clustering-deep-dive-1a2b3c4d5e",
        "medium.com",
      ),
    ).toBe("K Means Clustering Deep Dive");
  });
});

describe("agent-guardrails & intent routing", () => {
  test("permits greetings and blocks blatant off-topic non-educational queries", () => {
    const greet = analyzePromptIntent("Hello! What can you help me with?");
    expect(greet.scope).toBe("greeting_or_help");
    expect(greet.isGreeting).toBe(true);
    expect(greet.mediaIntent).toBe("none");

    const offTopic = analyzePromptIntent("Give me celebrity gossip and gambling parlay picks");
    expect(offTopic.scope).toBe("off_topic");

    const eduQuery = analyzePromptIntent("Explain the physics behind curveballs");
    expect(eduQuery.scope).toBe("educational_or_research");
  });

  test("selects images, videos, both, or text-only based on prompt intent", () => {
    expect(analyzePromptIntent("Define idempotency in REST APIs").mediaIntent).toBe("none");
    expect(analyzePromptIntent("Show me an architecture diagram of transformers").mediaIntent).toBe("images");
    expect(analyzePromptIntent("Best video tutorials for learning Kubernetes").mediaIntent).toBe("videos");
    expect(analyzePromptIntent("Explain how transformer architecture works").mediaIntent).toBe("both");
    expect(
      analyzePromptIntent("Show me a diagram and video explaining neural networks").mediaIntent,
    ).toBe("both");
  });
});

describe("roadmap difficulty calibration & smooth transitions", () => {
  test("normalizes levels and enforces foundation bridge for intermediate learners", () => {
    expect(normalizeDifficultyLevel("intermediate")).toBe("intermediate");
    expect(normalizeDifficultyLevel("Senior / Advanced")).toBe("advanced");
    expect(normalizeDifficultyLevel("just starting")).toBe("beginner");

    const intermediateGuide = buildLevelTransitionDirectives("intermediate", "System Design");
    expect(intermediateGuide).toContain("Foundations & Prerequisite Bridge");
    expect(intermediateGuide).toContain("Transition to Architecture");

    const advancedGuide = buildLevelTransitionDirectives("advanced", "Distributed Databases");
    expect(advancedGuide).toContain("First-Principles Alignment");
  });

  test("blocks vague placeholder roadmap topics and waits for topic + diagnostic personalization", () => {
    expect(isGenericPlaceholderTopic("")).toBe(true);
    expect(isGenericPlaceholderTopic("General Study & Professional Skills")).toBe(true);
    expect(isGenericPlaceholderTopic("Kubernetes")).toBe(false);

    const vague = assessRoadmapPromptReadiness("Build a roadmap for me to learn");
    expect(vague.isRoadmapRequest).toBe(true);
    expect(vague.hasConcreteTopic).toBe(false);

    const missingContext = assessRoadmapPromptReadiness("Create a roadmap to learn Kubernetes");
    expect(missingContext.isRoadmapRequest).toBe(true);
    expect(missingContext.hasConcreteTopic).toBe(true);
    expect(missingContext.hasDiagnosticContext).toBe(false);

    const followUp = assessRoadmapPromptReadiness(
      "I am intermediate, know Docker basics, goal is production cluster deployment",
      ["Create a roadmap to learn Kubernetes"],
    );
    expect(followUp.isRoadmapRequest).toBe(true);
    expect(followUp.hasConcreteTopic).toBe(true);
    expect(followUp.hasDiagnosticContext).toBe(true);

    const directFull = assessRoadmapPromptReadiness(
      "Build an intermediate Python roadmap for backend interviews",
    );
    expect(directFull.isRoadmapRequest).toBe(true);
    expect(directFull.hasConcreteTopic).toBe(true);
    expect(directFull.hasDiagnosticContext).toBe(true);
  });

  test("filters noisy avatars/icons and accepts clean topic diagram URLs", () => {
    expect(isCleanTopicImageUrl("https://example.com/images/k-means-diagram.png")).toBe(true);
    expect(isCleanTopicImageUrl("https://example.com/user-avatar.png")).toBe(false);
    expect(isCleanTopicImageUrl("https://example.com/site-logo.svg")).toBe(false);
    expect(isCleanTopicImageUrl("ftp://example.com/img.png")).toBe(false);
  });
});
