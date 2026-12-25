export type WebResult = {
  title: string;
  url: string;
  domain: string;
  content: string;
  score?: number | undefined;
  publishedDate?: string | undefined;
};

export type ImageResult = { url: string; description: string | null };

type TavilyResponse = {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
    score?: number;
    published_date?: string;
  }>;
  images?: Array<string | { url?: string; description?: string }>;
  answer?: string;
};

export type TavilySearch = {
  results: WebResult[];
  images: ImageResult[];
  answer: string | null;
  error?: string;
};

export function extractDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function cleanSnippet(text?: string): string {
  if (!text) return "";
  return text
    .replace(
      /Download the eBook|Sign in to continue|Subscribe to our newsletter|Cookie settings|Privacy Policy|All rights reserved|Terms of service/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

async function searchDuckDuckGoFallback(query: string, limit = 5): Promise<WebResult[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const results: WebResult[] = [];

    const regex =
      /<a class="result__url" href="([^"]+)".*?>\s*(.*?)\s*<\/a>[\s\S]*?<a class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null && results.length < limit) {
      let rawUrl = match[1] || "";
      if (rawUrl.includes("uddg=")) {
        const decoded = decodeURIComponent(rawUrl.split("uddg=")[1]?.split("&")[0] || "");
        if (decoded) rawUrl = decoded;
      }
      const title = (match[2] || "").replace(/<[^>]+>/g, "").trim();
      const snippet = cleanSnippet((match[3] || "").replace(/<[^>]+>/g, "").trim());
      if (rawUrl.startsWith("http") && title) {
        results.push({
          title,
          url: rawUrl,
          domain: extractDomain(rawUrl),
          content: snippet,
        });
      }
    }
    return results;
  } catch {
    return [];
  }
}

import { createLRUCache } from "@/lib/cache.server";

// Cost-optimized in-memory search and photo cache (1-hour TTL, bounded LRU)
const SEARCH_CACHE_TTL_MS = 60 * 60 * 1000;
const searchCache = createLRUCache<TavilySearch>({ maxItems: 1000, ttlMs: SEARCH_CACHE_TTL_MS });
const photoCache = createLRUCache<ImageResult[]>({ maxItems: 1000, ttlMs: SEARCH_CACHE_TTL_MS });

/**
 * Robust web search API combining Tavily Search with DuckDuckGo fallback.
 * Uses basic depth (1 credit instead of 2 credits) and 1-hour in-memory caching to minimize cost.
 */
export async function tavilySearch(
  query: string,
  opts: {
    maxResults?: number;
    includeImages?: boolean;
    includeDomains?: string[];
    depth?: "basic" | "advanced";
    timeRange?: "day" | "week" | "month" | "year" | "d" | "w" | "m" | "y" | string;
  } = {},
): Promise<TavilySearch> {
  const key = process.env["TAVILY_API_KEY"];
  const maxResults = opts.maxResults ?? 5;
  const depth = opts.depth ?? "basic"; // Cost optimization: default to 'basic' (1 credit vs 2 credits)

  // Check cache first for $0 cost on repeated queries
  const cacheKey = `${query.toLowerCase().trim()}:${depth}:${opts.includeImages ? 1 : 0}:${opts.includeDomains?.slice().sort().join(",") ?? ""}:${maxResults}:${opts.timeRange ?? ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  if (key) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        signal: AbortSignal.timeout(4500),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          api_key: key,
          query,
          search_depth: depth,
          max_results: maxResults,
          include_answer: true,
          include_images: opts.includeImages ?? false,
          include_image_descriptions: opts.includeImages ?? false,
          ...(opts.timeRange ? { time_range: opts.timeRange } : {}),
          ...(opts.includeDomains?.length ? { include_domains: opts.includeDomains } : {}),
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as TavilyResponse;
        const validResults = (data.results ?? [])
          .filter((r): r is { title: string; url: string; content?: string; score?: number; published_date?: string } =>
            Boolean(r.url && r.title),
          )
          .map((r) => ({
            title: r.title,
            url: r.url,
            domain: extractDomain(r.url),
            content: cleanSnippet((r.content ?? "").slice(0, 1000)),
            score: r.score,
            publishedDate: r.published_date,
          }));

        if (validResults.length > 0) {
          const searchResult: TavilySearch = {
            results: validResults,
            images: (data.images ?? [])
              .map((img) =>
                typeof img === "string"
                  ? { url: img, description: null }
                  : { url: img.url ?? "", description: img.description ?? null },
              )
              .filter((img) => img.url.startsWith("http")),
            answer: data.answer ?? null,
          };

          searchCache.set(cacheKey, searchResult);

          return searchResult;
        }
      }
    } catch {
      // Fall through to DDG fallback
    }
  }

  // Fallback to DuckDuckGo search (0 cost)
  const fallbackResults = await searchDuckDuckGoFallback(query, maxResults);
  const fallbackSearch: TavilySearch = {
    results: fallbackResults,
    images: [],
    answer: null,
    ...(fallbackResults.length === 0 ? { error: "No search results found." } : {}),
  };

  searchCache.set(cacheKey, fallbackSearch);

  return fallbackSearch;
}

import { extractYouTubeId } from "@/lib/youtube";

export function youtubeIdFromUrl(url: string): string | null {
  return extractYouTubeId(url);
}

export function isCleanTopicImageUrl(url: string): boolean {
  if (!url || (!url.startsWith("https://") && !url.startsWith("http://"))) return false;
  const lower = url.toLowerCase();
  return !(
    lower.includes("avatar") ||
    lower.includes("logo") ||
    lower.includes("icon") ||
    lower.includes("favicon") ||
    lower.includes("placeholder") ||
    lower.includes("gravatar") ||
    lower.includes("badge") ||
    lower.includes("emoji") ||
    lower.includes("sprite") ||
    lower.endsWith(".ico")
  );
}

async function searchWikipediaImages(query: string, limit: number): Promise<ImageResult[]> {
  try {
    const endpoint = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5&prop=pageimages|info&pithumbsize=1000&format=json&origin=*`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { title?: string; thumbnail?: { source?: string } }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {});
    const out: ImageResult[] = [];
    for (const p of pages) {
      const src = p.thumbnail?.source;
      if (src && isCleanTopicImageUrl(src) && !out.some((i) => i.url === src)) {
        out.push({ url: src, description: p.title ?? query });
        if (out.length >= limit) break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * High-quality photo and diagram search for user queries.
 * Returns up to `limit` clean, deduplicated visual diagrams/photos.
 */
export async function searchTopicPhotos(query: string, limit = 2): Promise<ImageResult[]> {
  const photos: ImageResult[] = [];
  const cleanQuery = query.trim();
  const safeLimit = Math.max(1, Math.min(6, limit));
  const cacheKey = `${cleanQuery.toLowerCase()}:${safeLimit}`;

  // Check photo cache first
  const cached = photoCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // 1. Tavily Web Image Search (primary - returns actual web images from relevant articles)
  try {
    const tavRes = await tavilySearch(cleanQuery, {
      maxResults: 6,
      includeImages: true,
      depth: "basic",
    });
    for (const img of tavRes.images) {
      if (
        isCleanTopicImageUrl(img.url) &&
        !photos.some((p) => p.url === img.url)
      ) {
        photos.push({
          url: img.url,
          description: img.description || cleanQuery,
        });
        if (photos.length >= safeLimit) break;
      }
    }
  } catch {
    // Continue to fallback
  }

  // 2. Wikipedia Visual Fallback if fewer than requested images were found
  if (photos.length < safeLimit) {
    const wikiImgs = await searchWikipediaImages(cleanQuery, safeLimit - photos.length);
    for (const wImg of wikiImgs) {
      if (photos.length >= safeLimit) break;
      if (!photos.some((p) => p.url === wImg.url)) {
        photos.push(wImg);
      }
    }
  }

  const result = photos.slice(0, safeLimit);
  if (result.length > 0) {
    photoCache.set(cacheKey, result);
  }

  return result;
}
