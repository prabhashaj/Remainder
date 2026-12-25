import { generateText } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";

import { searchArxivServer } from "@/lib/academic-tools.server";
import { createAiGatewayProvider, getAiModelName } from "@/lib/ai-gateway.server";
import { createLRUCache } from "@/lib/cache.server";
import {
  VERIFIED_RESEARCH_DOMAINS,
  curateExploreResources,
  isVerifiedExploreUrl,
  mapRoadmapResourceToExplore,
  type ExploreResource,
} from "@/lib/explore-resources";
import { isCleanTopicImageUrl, searchTopicPhotos, tavilySearch } from "@/lib/tavily.server";
import { normalizeSlug } from "@/lib/universal-cache.server";
import { extractYouTubeId } from "@/lib/youtube";
import { searchYouTubeDirect } from "@/lib/youtube.server";
import { log } from "@/lib/logger.server";
import type { Database } from "@/integrations/supabase/types";

type Supabase = SupabaseClient<Database>;

const exploreL1 = createLRUCache<ExploreResource[]>({
  maxItems: 500,
  ttlMs: 24 * 60 * 60 * 1000,
});

function cleanTopicLabel(t: string | null | undefined): string {
  if (!t) return "";
  return t.replace(/^(Phase|Part|Section|Chapter|\d+\.)\s*\d*:?\s*/i, "").trim();
}

function filterRelevantArxivPapers(
  papers: Array<{ title: string; arxivUrl: string; summary: string }>,
  topicTitle: string,
): Array<{ title: string; url: string; domain: string; content: string }> {
  const stopWords = new Set(["the", "and", "for", "with", "into", "from", "using", "how", "what"]);
  const keyTerms = topicTitle
    .toLowerCase()
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  return papers
    .filter((p) => {
      if (keyTerms.length === 0) return true;
      const haystack = `${p.title} ${p.summary}`.toLowerCase();
      return keyTerms.some((term) => haystack.includes(term));
    })
    .map((p) => ({
      title: p.title,
      url: p.arxivUrl,
      domain: "arxiv.org",
      content: p.summary,
    }));
}

async function fetchVerifiedSourcesForTopic(
  topicTitle: string,
  subject: string,
): Promise<ExploreResource[]> {
  const cleanSubtopic = cleanTopicLabel(topicTitle);
  const cleanSubject = cleanTopicLabel(subject);
  const focused = [cleanSubtopic, cleanSubject].filter(Boolean).join(" ").trim();

  const [arxivPapers, authoritativeWeb] = await Promise.all([
    Promise.race([
      searchArxivServer(cleanSubtopic, { maxResults: 4 }).catch(() => []),
      new Promise<[]>((resolve) => setTimeout(() => resolve([]), 3200)),
    ]),
    tavilySearch(`${focused} research paper OR official documentation OR guide`, {
      maxResults: 6,
      depth: "basic",
      includeDomains: [...VERIFIED_RESEARCH_DOMAINS],
    }).catch(() => ({ results: [], images: [], answer: null })),
  ]);

  const relevantPapers = filterRelevantArxivPapers(arxivPapers, cleanSubtopic);
  return curateExploreResources([...relevantPapers, ...authoritativeWeb.results], 3);
}

async function persistExploreResources(
  supabase: Supabase,
  params: {
    userId: string;
    roadmapId: string;
    roadmapItemId: string | null;
    resources: ExploreResource[];
    replaceExisting?: boolean;
  },
): Promise<void> {
  if (params.resources.length === 0) return;

  try {
    let deleteQuery = supabase
      .from("roadmap_resources")
      .delete()
      .eq("roadmap_id", params.roadmapId)
      .eq("user_id", params.userId)
      .neq("kind", "video");

    deleteQuery = params.roadmapItemId
      ? deleteQuery.eq("roadmap_item_id", params.roadmapItemId)
      : deleteQuery.is("roadmap_item_id", null);

    if (params.replaceExisting) {
      await deleteQuery;
    }

    await supabase.from("roadmap_resources").insert(
      params.resources.map((r) => ({
        user_id: params.userId,
        roadmap_id: params.roadmapId,
        roadmap_item_id: params.roadmapItemId,
        title: r.title,
        url: r.url,
        kind: r.kind,
        duration_text: r.snippet || null,
      })),
    );
  } catch (err) {
    log("warn", "persist_explore_resources_failed", { error: String(err) });
  }
}

export type LessonImage = { url: string; caption: string | null };
export type LessonVideo = {
  title: string;
  url: string;
  youtube_id: string | null;
};

const LESSON_PROMPT = `You are a world-class educator and curriculum author inside Remispace, a calm learning workspace.
You write a deeply clear, intuition-first lesson for one sub-topic of a learning roadmap.

Pedagogical structure (write in warm, crisp, crystal-clear English):
1. **Why this matters & Mental Model (Opening, no title heading)**: Start with a concrete real-world scenario or relatable analogy showing the exact problem before introducing terminology. Add a \`> **Key insight:** ...\` blockquote summarizing the core intuition in 1 sentence.
2. **## How it works under the hood**: Break the mechanism into clear, numbered causal steps or focused subsections (3-5 subsections). Include a concrete worked trace with real numbers/inputs OR a clean Mermaid flowchart (\`\`\`mermaid ... \`\`\`) so the learner can *see* the mechanism move.
3. **## Tradeoffs & Concrete Comparison**: Include a crisp Markdown comparison table contrasting naive vs optimal, before vs after, or competing approaches across latency, complexity, failure modes, and when to use each.
4. **## Worked Example**: Provide clean, complete, runnable code with inline explanatory comments and expected output (if technical), or a concrete real-world case walkthrough with numbers (if non-technical).
5. **## Common pitfalls**: 3-4 sharp bullets calling out subtle misconceptions and *why* each fails in practice.
6. **## Try this now**: 2-3 active mini-exercises or "predict what happens if..." prompts.
7. **## Takeaways**: 3 crisp mental anchors the learner can recall weeks later.

Formatting & style rules (strict):
- **Never write dense walls of text**: Keep every paragraph to 2-3 sentences max, separated by clear headings, callouts, lists, or diagrams.
- **Bold** each key term the first time it appears; never bold whole sentences or headings.
- Write every formula in LaTeX: inline as $a^2 + b^2 = c^2$, and derived formulas on their own line as $$\\frac{dy}{dx} = 2x$$ with explicit operators (\\times, \\cdot) and no bracket delimiters.
- Use fenced code blocks with a language tag; use \`inline code\` for identifiers and commands. Keep Mermaid node labels simple without HTML tags.
- Ground facts in the provided web research; prefer current (2026) best practice and concrete mechanisms over vague buzzwords.
- Do not invent links or embed images; the app renders visuals cleanly alongside the lesson.
- NO EMOJIS anywhere in text or headings.
- Aim for 700-1050 words of high-signal, easy-to-follow teaching.`;

/**
 * Generates a full lesson for a roadmap sub-topic: researched markdown content,
 * illustrative images (Tavily), and vetted YouTube videos for further study.
 */
export async function writeLesson(params: {
  itemId: string;
  apiKey: string;
  supabase: Supabase;
  userId: string;
  force?: boolean;
  traceId?: string;
}): Promise<{
  success: boolean;
  error?: string;
  title?: string;
  cached?: boolean;
}> {
  const { supabase, itemId } = params;
  log(
    "info",
    "agent_start",
    { agent: "curriculum", itemId },
    { userId: params.userId, traceId: params.traceId },
  );

  const { data: item, error: itemErr } = await supabase
    .from("roadmap_items")
    .select("id, title, detail, phase, parent_id, roadmap_id, content")
    .eq("id", itemId)
    .maybeSingle();
  if (itemErr) return { success: false, error: itemErr.message };
  if (!item) return { success: false, error: "Sub-topic not found" };
  if (item.content && !params.force) return { success: true, cached: true, title: item.title };

  const [{ data: roadmap }, { data: parent }] = await Promise.all([
    supabase.from("roadmaps").select("topic").eq("id", item.roadmap_id).maybeSingle(),
    item.parent_id
      ? supabase.from("roadmap_items").select("title").eq("id", item.parent_id).maybeSingle()
      : Promise.resolve({ data: null as { title: string } | null }),
  ]);

  const subject = roadmap?.topic ?? "";

  // 1. Check Global Subtopic Lesson Cache (CAG)
  if (!params.force) {
    const { getCachedLesson } = await import("@/lib/universal-cache.server");
    const cachedLesson = await getCachedLesson(supabase, subject, item.title);
    if (cachedLesson && cachedLesson.content) {
      const cachedImages: LessonImage[] = Array.isArray(cachedLesson.images)
        ? cachedLesson.images
            .filter((img): img is LessonImage => Boolean(img && typeof img.url === "string" && isCleanTopicImageUrl(img.url)))
            .slice(0, 2)
        : [];
      if (cachedImages.length < 2) {
        const extraPhotos = await searchTopicPhotos(
          [item.title, subject].filter(Boolean).join(" "),
          2,
        );
        for (const photo of extraPhotos) {
          if (cachedImages.length >= 2) break;
          if (!cachedImages.some((i) => i.url === photo.url)) {
            cachedImages.push({ url: photo.url, caption: photo.description });
          }
        }
      }

      await supabase
        .from("roadmap_items")
        .update({
          content: cachedLesson.content,
          images: cachedImages as never,
          video_links: (cachedLesson.videos || []) as never,
          content_status: "ready",
        })
        .eq("id", itemId);

      // Seed curated reading resources from cache if this item doesn't have any yet
      const exploreKey = `verified:${normalizeSlug(subject)}:${normalizeSlug(item.title)}`;
      const cachedExplore = exploreL1.get(exploreKey);
      if (cachedExplore && cachedExplore.length > 0) {
        const { count } = await supabase
          .from("roadmap_resources")
          .select("id", { count: "exact", head: true })
          .eq("roadmap_item_id", itemId)
          .neq("kind", "video");
        if (!count) {
          void persistExploreResources(supabase, {
            userId: params.userId,
            roadmapId: item.roadmap_id,
            roadmapItemId: item.id,
            resources: cachedExplore,
          });
        }
      }

      return { success: true, cached: true, title: item.title };
    }
  }

  await supabase.from("roadmap_items").update({ content_status: "generating" }).eq("id", itemId);

  // Build targeted search queries: keep them short and specific.
  // Core = subtopic + roadmap domain (e.g. "Scaling Strategies context engineering AI").
  // Only include phase/parent if they add meaningful disambiguating words not already present.
  const cleanTitle = (t: string | null | undefined): string => {
    if (!t) return "";
    return t.replace(/^(Phase|Part|Section|Chapter|\d+\.)\s*\d*:?\s*/i, "").trim();
  };

  const cleanRoadmap = cleanTitle(subject);
  const cleanParent = cleanTitle(parent?.title);
  const cleanSubtopic = cleanTitle(item.title);

  // Check if a string adds unique words not already covered by the base
  const addsUniqueWords = (candidate: string, base: string): boolean => {
    const baseWords = new Set(
      base
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
    return candidate
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .some((w) => !baseWords.has(w));
  };

  // The primary query is always: "SubTopic RoadmapDomain"
  const primaryQuery = [cleanSubtopic, cleanRoadmap].filter(Boolean).join(" ");

  // Only add parent topic if it disambiguates (adds words not in primary query)
  const disambiguator =
    cleanParent && addsUniqueWords(cleanParent, primaryQuery) ? cleanParent : "";

  const focusedQuery = [cleanSubtopic, disambiguator, cleanRoadmap].filter(Boolean).join(" ");

  // Search queries — precise and human-search-like, not a sentence dump
  const researchQuery = `${focusedQuery} explained guide`;
  const imageQuery = `${focusedQuery} diagram illustration`;
  const ytSearchQuery = `${cleanSubtopic} ${cleanRoadmap} tutorial`;

  // Track the focused query for relevance ranking later
  const fullContextQuery = focusedQuery;

  const [research, imageSearch, directYtVideos, tavilyVideoSearch, arxivPapers, verifiedWeb] =
    await Promise.all([
      tavilySearch(researchQuery, {
        maxResults: 6,
        includeImages: true,
        depth: "basic",
      }),
      tavilySearch(imageQuery, {
        maxResults: 6,
        includeImages: true,
        depth: "basic",
      }),
      searchYouTubeDirect(ytSearchQuery, 6),
      tavilySearch(`${cleanSubtopic} in ${cleanRoadmap} site:youtube.com`, {
        maxResults: 6,
        depth: "basic",
      }),
      Promise.race([
        searchArxivServer(cleanSubtopic, { maxResults: 3 }).catch(() => []),
        new Promise<[]>((resolve) => setTimeout(() => resolve([]), 3200)),
      ]),
      tavilySearch(`${cleanSubtopic} ${cleanRoadmap} documentation OR paper`, {
        maxResults: 5,
        depth: "basic",
        includeDomains: [...VERIFIED_RESEARCH_DOMAINS],
      }).catch(() => ({ results: [], images: [], answer: null })),
    ]);

  const researchBlock = research.results.length
    ? research.results.map((r, i) => `[${i + 1}] ${r.title} (${r.url})\n${r.content}`).join("\n\n")
    : "No web research available — rely on well-established fundamentals only.";

  const gateway = createAiGatewayProvider(params.apiKey);

  let content: string;
  try {
    const result = await generateText({
      model: gateway(getAiModelName()),
      system: LESSON_PROMPT,
      maxRetries: 5,
      prompt: `Roadmap subject: ${subject}
Topic: ${parent?.title ?? item.phase}
Sub-topic to teach: ${item.title}
${item.detail ? `Intent: ${item.detail}` : ""}

Web research:
${researchBlock}

Write the lesson now.`,
    });
    content = result.text.trim();
  } catch (err) {
    await supabase.from("roadmap_items").update({ content_status: "error" }).eq("id", itemId);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Lesson generation failed",
    };
  }

  const images: LessonImage[] = [];
  for (const img of [...imageSearch.images, ...research.images]) {
    if (images.length >= 2) break;
    if (
      isCleanTopicImageUrl(img.url) &&
      !images.some((existing) => existing.url === img.url)
    ) {
      images.push({
        url: img.url,
        caption: img.description,
      });
    }
  }

  // Fallback searches if fewer than 2 clean images were found
  if (images.length < 2) {
    const fallbackPhotos = await searchTopicPhotos(fullContextQuery, 2);
    for (const photo of fallbackPhotos) {
      if (images.length >= 2) break;
      if (!images.some((img) => img.url === photo.url)) {
        images.push({ url: photo.url, caption: photo.description });
      }
    }
  }
  if (images.length < 2 && cleanSubtopic && cleanSubtopic !== fullContextQuery) {
    const broadPhotos = await searchTopicPhotos(cleanSubtopic, 2);
    for (const photo of broadPhotos) {
      if (images.length >= 2) break;
      if (!images.some((img) => img.url === photo.url)) {
        images.push({ url: photo.url, caption: photo.description });
      }
    }
  }

  const seen = new Set<string>();
  const videos: LessonVideo[] = [];

  // 1. First add direct YouTube search results (guaranteed high-quality videos)
  for (const v of directYtVideos) {
    const id = extractYouTubeId(v.id || v.url);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    videos.push({
      title: v.title,
      url: v.url,
      youtube_id: id,
    });
    if (videos.length >= 2) break;
  }

  // 2. If needed, fallback to Tavily video results
  if (videos.length < 2) {
    for (const r of tavilyVideoSearch.results) {
      const id = extractYouTubeId(r.url);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      videos.push({
        title: r.title,
        url: r.url,
        youtube_id: id,
      });
      if (videos.length >= 2) break;
    }
  }

  const { error: updateErr } = await supabase
    .from("roadmap_items")
    .update({
      content,
      images: images as never,
      video_links: videos as never,
      content_status: "ready",
    })
    .eq("id", itemId);
  if (updateErr) return { success: false, error: updateErr.message };

  // Asynchronously save to universal lesson cache for all future learners
  const { saveCachedLesson } = await import("@/lib/universal-cache.server");
  void saveCachedLesson(
    supabase,
    subject,
    item.title,
    item.title,
    content,
    images,
    videos,
  ).catch(() => {});

  const relevantPapers = filterRelevantArxivPapers(arxivPapers, cleanSubtopic);
  const exploreResources = curateExploreResources(
    [...relevantPapers, ...verifiedWeb.results, ...research.results],
    3,
  );
  const exploreKey = `verified:${normalizeSlug(subject)}:${normalizeSlug(item.title)}`;
  if (exploreResources.length > 0) {
    exploreL1.set(exploreKey, exploreResources);
  }

  // Mirror curated sources & videos into roadmap_resources so learners can explore more per chapter and roadmap.
  await Promise.all([
    persistExploreResources(supabase, {
      userId: params.userId,
      roadmapId: item.roadmap_id,
      roadmapItemId: item.id,
      resources: exploreResources,
      replaceExisting: true,
    }),
    videos.length > 0
      ? supabase.from("roadmap_resources").insert(
          videos.map((v) => ({
            user_id: params.userId,
            roadmap_id: item.roadmap_id,
            roadmap_item_id: item.id,
            title: v.title,
            url: v.url,
            kind: "video",
          })),
        )
      : Promise.resolve(),
  ]);

  return { success: true, title: item.title };
}

/**
 * Retrieves or generates curated "Resources to Explore" sources for a chapter/lesson item.
 * Persists results in `roadmap_resources` so subsequent visits load instantaneously.
 */
export async function getOrCurateItemExploreResources(params: {
  itemId: string;
  userId: string;
  supabase: Supabase;
  forceRefresh?: boolean;
}): Promise<ExploreResource[]> {
  const { supabase, itemId, userId, forceRefresh = false } = params;

  if (!forceRefresh) {
    const { data: existing } = await supabase
      .from("roadmap_resources")
      .select("id, title, url, kind, duration_text")
      .eq("roadmap_item_id", itemId)
      .neq("kind", "video")
      .order("created_at", { ascending: true });

    if (existing && existing.length > 0) {
      const verifiedExisting = existing
        .filter((r) => isVerifiedExploreUrl(r.url))
        .map(mapRoadmapResourceToExplore)
        .slice(0, 3);
      if (verifiedExisting.length >= 2) {
        return verifiedExisting;
      }
    }
  }

  const { data: item } = await supabase
    .from("roadmap_items")
    .select("id, title, phase, parent_id, roadmap_id")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return [];

  const { data: roadmap } = await supabase
    .from("roadmaps")
    .select("topic")
    .eq("id", item.roadmap_id)
    .maybeSingle();

  const subject = roadmap?.topic ?? "";
  const cacheKey = `verified:${normalizeSlug(subject)}:${normalizeSlug(item.title)}`;

  if (!forceRefresh) {
    const cached = exploreL1.get(cacheKey);
    const verifiedCached = (cached ?? []).filter((r) => isVerifiedExploreUrl(r.url)).slice(0, 3);
    if (verifiedCached.length >= 2) {
      void persistExploreResources(supabase, {
        userId,
        roadmapId: item.roadmap_id,
        roadmapItemId: item.id,
        resources: verifiedCached,
        replaceExisting: true,
      });
      return verifiedCached;
    }
  }

  const curated = await fetchVerifiedSourcesForTopic(item.title, subject);
  if (curated.length > 0) {
    exploreL1.set(cacheKey, curated);
    await persistExploreResources(supabase, {
      userId,
      roadmapId: item.roadmap_id,
      roadmapItemId: item.id,
      resources: curated,
      replaceExisting: true,
    });
  }
  return curated;
}

/**
 * Retrieves or generates curated "Resources to Explore" sources for an entire roadmap/topic.
 */
export async function getOrCurateRoadmapExploreResources(params: {
  roadmapId: string;
  userId: string;
  supabase: Supabase;
  forceRefresh?: boolean;
}): Promise<ExploreResource[]> {
  const { supabase, roadmapId, userId, forceRefresh = false } = params;

  if (!forceRefresh) {
    const { data: existing } = await supabase
      .from("roadmap_resources")
      .select("id, title, url, kind, duration_text")
      .eq("roadmap_id", roadmapId)
      .neq("kind", "video")
      .order("created_at", { ascending: true })
      .limit(9);

    if (existing && existing.length >= 3) {
      const unique: ExploreResource[] = [];
      const seenUrls = new Set<string>();
      for (const row of existing) {
        const key = row.url.trim().toLowerCase();
        if (seenUrls.has(key)) continue;
        seenUrls.add(key);
        unique.push(mapRoadmapResourceToExplore(row));
        if (unique.length >= 6) break;
      }
      return unique;
    }
  }

  const { data: roadmap } = await supabase
    .from("roadmaps")
    .select("id, topic")
    .eq("id", roadmapId)
    .maybeSingle();
  if (!roadmap) return [];

  const cacheKey = `roadmap:${normalizeSlug(roadmap.topic)}`;
  if (!forceRefresh) {
    const cached = exploreL1.get(cacheKey);
    if (cached && cached.length > 0) {
      await persistExploreResources(supabase, {
        userId,
        roadmapId: roadmap.id,
        roadmapItemId: null,
        resources: cached,
      });
      return cached;
    }
  }

  const search = await tavilySearch(
    `${cleanTopicLabel(roadmap.topic)} best documentation guide textbook interactive resources`,
    { maxResults: 8, depth: "basic" },
  );
  const curated = curateExploreResources(search.results, 6);
  if (curated.length > 0) {
    exploreL1.set(cacheKey, curated);
    await persistExploreResources(supabase, {
      userId,
      roadmapId: roadmap.id,
      roadmapItemId: null,
      resources: curated,
      replaceExisting: forceRefresh,
    });
  }
  return curated;
}
