import { z } from "zod";
import { tool } from "ai";
import { wrapTool } from "./wrap-tool";
import type { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

import { runResearch } from "@/lib/agents/research.server";
import { runDeepResearch } from "@/lib/agents/deep-research.server";
import { searchTopicPhotos, tavilySearch } from "@/lib/tavily.server";
import { extractYouTubeId, getYouTubeWatchUrl } from "@/lib/youtube";
import { searchYouTubeDirect } from "@/lib/youtube.server";
import {
  searchArxivServer,
  searchPapersServer,
  searchDocsServer,
} from "@/lib/academic-tools.server";
import { getLiveWeatherServer } from "@/lib/weather.server";

export function getResearchTools(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
  traceId: string,
  threadId: string | null,
  key: string,
  enableDeepResearch = false,
) {
  // Base general research tools available for all standard queries
  const baseTools = {
    researchResources: tool({
      description:
        "Find tutorials, videos, and courses for a learning topic using web search. Saves results to the user's roadmap.",
      inputSchema: z.object({
        topic: z.string().describe("The topic to find learning resources for"),
        roadmap_id: z
          .string()
          .nullable()
          .describe("ID of the roadmap to attach resources to, or null"),
      }),
      execute: async ({ topic, roadmap_id }: { topic: string; roadmap_id: string | null }) =>
        wrapTool(
          "researchResources",
          () =>
            runResearch({
              topic,
              roadmapId: roadmap_id,
              apiKey: key,
              supabase,
              userId,
              traceId,
            }),
          supabase,
          userId,
          traceId,
          threadId,
          { topic, roadmap_id },
        ),
    }),

    webSearch: tool({
      description:
        "Search the web for verified, up-to-date information, news, current facts, API docs, libraries, and emerging technical topics. Use ALWAYS whenever answering queries anchored in time (2024-2026), live events, specific named tools/frameworks/protocols, or whenever you need to verify facts. Do NOT use for personal workspace questions (tasks, goals, roadmaps, notes) which are already in context. Always ground answers in returned sources and append a '### Sources' section at the end of your response with clickable markdown links.",
      inputSchema: z.object({
        query: z
          .string()
          .describe(
            "The targeted search query, including domain context keywords if needed for disambiguation",
          ),
        time_range: z
          .enum(["day", "week", "month", "year", "d", "w", "m", "y"])
          .optional()
          .describe("Optional time range for the search (e.g. 'day' for yesterday/today, 'week' for recent events)"),
        depth: z
          .enum(["basic", "advanced"])
          .optional()
          .describe("Search depth. Use 'advanced' when conducting deep research, in-depth analysis, or literature reviews; defaults to 'basic' for standard fast lookups."),
      }),
      execute: async ({ query, time_range, depth }) =>
        wrapTool(
          "webSearch",
          async () => {
            const searchDepth = depth ?? "basic";
            const res = await tavilySearch(query, {
              maxResults: searchDepth === "advanced" ? 8 : 5,
              depth: searchDepth,
              ...(time_range ? { timeRange: time_range } : {}),
            });
            const formattedSources = res.results
              .slice(0, 3)
              .map((r, i) => `${i + 1}. [**${r.title}**](${r.url}) — *${r.domain}*`);

            return {
              answer: res.answer,
              results: res.results.map((r) => ({
                title: r.title,
                url: r.url,
                domain: r.domain,
                content: r.content,
                score: r.score,
                publishedDate: r.publishedDate,
              })),
              sources_markdown: formattedSources.join("\n"),
              citation_instruction:
                "Include inline citations [1], [2] after key claims, and append a concise '### Sources' section listing only the 2-3 highest-authority verified sources (papers, official docs, or top articles).",
              error: res.error ?? null,
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { query },
        ),
    }),

    getWeather: tool({
      description:
        "Get live, real-time weather conditions, current temperature, humidity, wind, cloud cover, and forecasts for any city or location in the world. Use ALWAYS when asked about the weather, temperature, or forecast for any place.",
      inputSchema: z.object({
        location: z.string().describe("City, region, or place name (e.g. 'Hyderabad', 'Tokyo', 'London')"),
      }),
      execute: async ({ location }: { location: string }) =>
        wrapTool(
          "getWeather",
          async () => {
            const weather = await getLiveWeatherServer(location);
            return {
              ...weather,
              sources_markdown: `1. [**${weather.source.name}**](${weather.source.url}) — *${weather.source.domain}*`,
              citation_instruction:
                "State the current condition, temperature (°C/°F), humidity, wind, and forecast accurately, and append the Open-Meteo source link in your '### Sources' section.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { location },
        ),
    }),

    searchArxiv: tool({
      description:
        "Search arXiv for research papers in physics, computer science, mathematics, quantitative biology, and statistics. Supports sorting by newest submitted dates and filtering by minimum publication year.",
      inputSchema: z.object({
        query: z.string().describe("Search query or paper topic"),
        sortBy: z
          .enum(["relevance", "submittedDate", "lastUpdatedDate"])
          .optional()
          .describe("Sorting criteria (use 'submittedDate' when newest/latest papers are requested)"),
        yearMin: z
          .number()
          .optional()
          .describe("Optional minimum publication year (e.g. 2024, 2025, 2026)"),
        category: z
          .string()
          .optional()
          .describe("arXiv category (e.g. 'cs.CV', 'cs.AI', 'cs.LG', 'cs.CL')"),
      }),
      execute: async ({ query, sortBy, yearMin, category }) =>
        wrapTool(
          "searchArxiv",
          async () => {
            const papers = await searchArxivServer(query, {
              sortBy,
              yearMin,
              category,
              maxResults: 6,
            });
            const formattedSources = papers
              .slice(0, 3)
              .map(
                (p, i) =>
                  `${i + 1}. [**${p.title}**](${p.arxivUrl}) (${p.published || "N/A"}) — *${p.authors.slice(0, 2).join(", ")}${p.authors.length > 2 ? " et al." : ""}*`,
              );

            return {
              papers: papers.map((p) => ({
                title: p.title,
                url: p.arxivUrl,
                pdfUrl: p.pdfUrl,
                authors: p.authors,
                published: p.published,
                summary: p.summary,
              })),
              sources_markdown: formattedSources.join("\n"),
              citation_instruction:
                "Cite paper titles as clickable markdown links to their arXiv abstract URLs, and append them to '### Sources'.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { query },
        ),
    }),

    searchPapers: tool({
      description:
        "Search peer-reviewed academic literature and scientific papers via Semantic Scholar across all disciplines (medicine, biology, CS, social sciences, physics). Returns citation counts, open-access PDFs, and TLDR summaries.",
      inputSchema: z.object({
        query: z.string().describe("Research topic, keywords, or paper title"),
        yearMin: z.number().optional().describe("Optional minimum publication year"),
      }),
      execute: async ({ query, yearMin }) =>
        wrapTool(
          "searchPapers",
          async () => {
            const papers = await searchPapersServer(query, {
              yearMin,
              maxResults: 6,
            });
            const formattedSources = papers
              .slice(0, 3)
              .map(
                (p, i) =>
                  `${i + 1}. [**${p.title}**](${p.url}) (${p.year ?? "N/A"}) — *${p.authors.slice(0, 2).join(", ")}${p.authors.length > 2 ? " et al." : ""}* (Citations: ${p.citationCount ?? 0})`,
              );

            return {
              papers: papers.map((p) => ({
                title: p.title,
                url: p.url,
                authors: p.authors,
                year: p.year,
                citationCount: p.citationCount,
                abstract: p.abstract,
              })),
              sources_markdown: formattedSources.join("\n"),
              citation_instruction:
                "Cite paper titles with clickable links to their Semantic Scholar pages, and append them to '### Sources'.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { query },
        ),
    }),

    searchDocs: tool({
      description:
        "Search official documentation for popular open-source libraries and frameworks (React, Next.js, TanStack, Tailwind, Supabase, PyTorch, LangChain, etc.).",
      inputSchema: z.object({
        library: z
          .string()
          .describe(
            "Library name (e.g. 'react', 'nextjs', 'tanstack-router', 'supabase', 'pytorch')",
          ),
        query: z.string().describe("Specific feature, API, hook, or function to look up"),
      }),
      execute: async ({ library, query }) =>
        wrapTool(
          "searchDocs",
          async () => {
            const res = await searchDocsServer(library, query);
            return {
              results: res,
              citation_instruction:
                "Cite official documentation URLs in markdown and provide accurate API signatures and examples.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { library, query },
        ),
    }),

    searchPhotos: tool({
      description:
        "Search the web for a clean educational diagram, chart, photo, or visual illustration for a topic when a visual aids understanding or when requested by the user.",
      inputSchema: z.object({
        query: z.string().describe("The visual topic or image search query"),
      }),
      execute: async ({ query }: { query: string }) =>
        wrapTool(
          "searchPhotos",
          async () => {
            const res = await searchTopicPhotos(query, 2);
            const photos = res
              .slice(0, 2)
              .map((img) => ({ url: img.url, caption: img.description ?? query }));
            return {
              query,
              photos,
              instruction:
                "Render 1-2 relevant images cleanly in your response using markdown syntax: ![caption](url). Never fabricate image URLs.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { query },
        ),
    }),

    searchVideos: tool({
      description:
        "Find verified, high-signal educational YouTube videos or lectures for a topic when videos are helpful or requested. Returned watch URLs are rendered automatically as interactive video players in chat.",
      inputSchema: z.object({
        query: z.string().describe("Focused educational video search query"),
      }),
      execute: async ({ query }: { query: string }) =>
        wrapTool(
          "searchVideos",
          async () => {
            const [direct, fallback] = await Promise.all([
              searchYouTubeDirect(query, 4),
              tavilySearch(`${query} site:youtube.com`, { maxResults: 4, depth: "basic" }),
            ]);

            const seen = new Set<string>();
            const videos: Array<{
              title: string;
              url: string;
              youtube_id: string;
              channel?: string;
            }> = [];

            for (const v of direct) {
              const id = extractYouTubeId(v.id || v.url);
              if (!id || seen.has(id)) continue;
              seen.add(id);
              videos.push({
                title: v.title,
                url: getYouTubeWatchUrl(id),
                youtube_id: id,
                channel: v.channel,
              });
              if (videos.length >= 2) break;
            }

            if (videos.length < 2) {
              for (const r of fallback.results) {
                const id = extractYouTubeId(r.url);
                if (!id || seen.has(id)) continue;
                seen.add(id);
                videos.push({
                  title: r.title,
                  url: getYouTubeWatchUrl(id),
                  youtube_id: id,
                });
                if (videos.length >= 2) break;
              }
            }

            return {
              query,
              videos,
              instruction:
                "Include 1-2 of these exact YouTube watch links in a short '### Recommended Videos' section so Remispace renders interactive embedded players inline. Only cite URLs returned above.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { query },
        ),
    }),
  };

  // Only include the heavy multi-agent Deep Research workflow when explicitly requested by user toggle
  if (!enableDeepResearch) {
    return baseTools;
  }

  return {
    ...baseTools,
    deepResearch: tool({
      description:
        "Execute an in-depth multi-agent technical research investigation. Only invoked when the user has explicitly enabled Deep Research Mode. Coordinates parallel worker subagents across arXiv, Semantic Scholar, and Web index, and returns a verified, mathematically rigorous synthesis.",
      inputSchema: z.object({
        topic: z
          .string()
          .describe(
            "The specific technical, scientific, or architectural topic to research thoroughly",
          ),
      }),
      execute: async ({ topic }: { topic: string }) =>
        wrapTool(
          "deepResearch",
          async () => {
            const { getRemainingLimitsServer, getCurrentWeekStart } = await import("@/lib/limits");
            const limits = await getRemainingLimitsServer(supabase, userId);
            if (!limits.deepResearch.canCreate) {
              return {
                limitReached: true,
                resource: "deepResearch",
                limit: limits.deepResearch.limit,
                used: limits.deepResearch.used,
                remaining: 0,
                summary: `Upgrade Required! You have reached your limit of ${limits.deepResearch.limit} deep research investigations this week. Please tell the user to upgrade their subscription.`,
                topic,
                report: `### Weekly Limit Reached\n\nYou have used all **${limits.deepResearch.limit}** deep research requests allowed on your ${limits.isPremium ? "Pro" : "Free"} plan this week (${limits.isPremium ? "Pro: 5/week" : "Free: 2/week"}).\n\n${limits.isPremium ? "Your weekly quota will reset at the start of next week." : "Upgrade to Remispace Pro for 5 deep research investigations per week, plus higher roadmap and notebook limits."}`,
                plan: { topic, scope: "Weekly Limit Reached", temporalConstraints: "", keyDimensions: [] },
                subtasks: [],
                actionTrail: [{ step: "Limit verification", status: "completed", details: `Weekly limit of ${limits.deepResearch.limit} reached.` }],
                subagentResults: [],
                sourcesMarkdown: "",
                citation_instruction:
                  "Inform the user that their deep research limit for the week has been reached and prompt them to upgrade or wait for the weekly reset.",
              };
            }

            const res = await runDeepResearch({
              topic,
              apiKey: key,
              supabase,
              userId,
              traceId,
            });

            // Record usage
            const weekStart = getCurrentWeekStart();
            const { error: usageErr } = await supabase.from("usage_logs").upsert(
              {
                user_id: userId,
                week_start_date: weekStart,
                deep_research_used: limits.deepResearch.used + 1,
              },
              { onConflict: "user_id,week_start_date" },
            );
            if (usageErr) {
              const { log } = await import("@/lib/logger.server");
              log("error", "usage_record_deep_research_failed", { error: usageErr.message }, { userId });
            }

            return {
              topic: res.topic,
              plan: res.plan,
              subtasks: res.subtasks.map((s) => ({
                id: s.id,
                title: s.title,
                objective: s.objective,
              })),
              action_trail: res.actionTrail,
              subagents_count: res.subagentResults.length,
              verified_papers_count: res.subagentResults.reduce(
                (acc, s) => acc + s.papers.length,
                0,
              ),
              report: res.report,
              sources_markdown: res.sourcesMarkdown,
              citation_instruction:
                "Deliver the synthesized comprehensive report with mathematical LaTeX expressions ($$inline$$ / $$$$block$$$$), clear structured comparisons, and verified clickable citations. Keep completely emoji-free.",
            };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { topic },
        ),
    }),
  };
}
