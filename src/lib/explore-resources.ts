export type ExploreResourceKind =
  | "docs"
  | "paper"
  | "guide"
  | "article"
  | "interactive"
  | "video";

export type ExploreResource = {
  id?: string;
  title: string;
  url: string;
  domain: string;
  kind: ExploreResourceKind;
  snippet: string;
};

export const EXPLORE_KIND_META: Record<
  ExploreResourceKind,
  { label: string; badgeClass: string; cta: string }
> = {
  docs: {
    label: "Official Docs",
    badgeClass: "border-sky-500/30 bg-sky-500/10 text-sky-400",
    cta: "Read docs",
  },
  paper: {
    label: "Research Paper",
    badgeClass: "border-violet-500/30 bg-violet-500/10 text-violet-400",
    cta: "View paper",
  },
  interactive: {
    label: "Interactive Lab",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    cta: "Explore lab",
  },
  guide: {
    label: "Deep Guide",
    badgeClass: "border-primary/35 bg-primary/10 text-primary",
    cta: "Open guide",
  },
  article: {
    label: "Deep Dive",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    cta: "Read article",
  },
  video: {
    label: "Video",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-400",
    cta: "Watch video",
  },
};

export function extractHostname(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function cleanResourceSnippet(raw?: string | null, maxLen = 155): string {
  if (!raw) return "";
  const cleaned = raw
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^#+\s*/g, "")
    .replace(/\s+#+\s*/g, " ")
    .replace(/(Sign in to continue|Subscribe to our newsletter|Accept all cookies|Cookie Policy)\.?/gi, "")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

const BARE_BRAND_TITLES = new Set([
  "medium",
  "linkedin",
  "substack",
  "towards data science",
  "wikipedia",
  "github",
  "untitled",
  "home",
  "blog",
]);

/** Clean scraped titles by stripping emojis/markdown noise and expanding bare domain titles from the URL slug. */
export function cleanResourceTitle(rawTitle: string, url: string, domain: string): string {
  const cleaned = rawTitle
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^#+\s*/g, "")
    .trim();

  if (cleaned && !BARE_BRAND_TITLES.has(cleaned.toLowerCase())) {
    return cleaned;
  }

  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, "");
    const segments = pathname.split("/").filter(Boolean);
    const lastSeg = segments.at(-1) ?? "";
    const slugWords = lastSeg
      .replace(/-[a-f0-9]{8,}$/i, "")
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (slugWords.length >= 6) {
      return slugWords.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  } catch {
    // Ignore malformed URLs
  }

  return cleaned || domain;
}

export function classifyExploreKind(url: string, title: string): ExploreResourceKind {
  const host = extractHostname(url);
  const path = url.toLowerCase();
  const text = `${host} ${path} ${title.toLowerCase()}`;

  if (
    host.includes("youtube.com") ||
    host === "youtu.be" ||
    host.includes("vimeo.com")
  ) {
    return "video";
  }

  if (
    host.includes("arxiv.org") ||
    host.includes("openreview.net") ||
    host.includes("neurips.cc") ||
    host.includes("aclanthology.org") ||
    host.includes("semanticscholar.org") ||
    host.includes("ieee.org") ||
    host.includes("acm.org") ||
    host.includes("nature.com") ||
    host.includes("science.org") ||
    path.endsWith(".pdf")
  ) {
    return "paper";
  }

  if (
    host.startsWith("docs.") ||
    host.includes("developer.mozilla.org") ||
    host.includes("react.dev") ||
    host.includes("typescriptlang.org") ||
    host.includes("python.org") ||
    host.includes("pytorch.org") ||
    host.includes("tensorflow.org") ||
    host.includes("scikit-learn.org") ||
    host.includes("postgresql.org") ||
    host.includes("kubernetes.io") ||
    host.includes("wikipedia.org") ||
    host.includes("stanford.edu") ||
    host.includes("mit.edu") ||
    path.includes("/docs/") ||
    path.includes("/documentation") ||
    path.includes("/reference/")
  ) {
    return "docs";
  }

  if (
    host.includes("distill.pub") ||
    host.includes("observablehq.com") ||
    host.includes("codepen.io") ||
    host.includes("codesandbox.io") ||
    host.includes("kaggle.com") ||
    host.includes("colab.research.google.com") ||
    host.includes("huggingface.co/spaces") ||
    host.includes("visualgo.net") ||
    host.includes("brilliant.org") ||
    text.includes("interactive") ||
    text.includes("playground") ||
    text.includes("visualizer")
  ) {
    return "interactive";
  }

  if (
    text.includes("guide") ||
    text.includes("tutorial") ||
    text.includes("handbook") ||
    text.includes("explained") ||
    text.includes("fundamentals") ||
    host.includes("realpython.com") ||
    host.includes("freecodecamp.org") ||
    host.includes("geeksforgeeks.org")
  ) {
    return "guide";
  }

  return "article";
}

function normalizeUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./i, "").toLowerCase()}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** Curate high-signal external learning sources for "Resources to Explore". */
export function curateExploreResources(
  results: Array<{ title?: string; url?: string; domain?: string; content?: string }>,
  limit = 6,
): ExploreResource[] {
  const seenUrls = new Set<string>();
  const domainCounts = new Map<string, number>();
  const curated: ExploreResource[] = [];

  for (const r of results) {
    const rawUrl = (r.url ?? "").trim();
    if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) continue;

    const domain = (r.domain?.trim() || extractHostname(rawUrl)).replace(/^www\./i, "").toLowerCase();
    if (!domain) continue;

    const kind = classifyExploreKind(rawUrl, r.title ?? "");
    // Keep non-video reading/interactive/reference sources here since YouTube has its own player section.
    if (kind === "video") continue;

    const urlKey = normalizeUrlKey(rawUrl);
    if (seenUrls.has(urlKey)) continue;

    const countForDomain = domainCounts.get(domain) ?? 0;
    if (countForDomain >= 2) continue;

    const title = cleanResourceTitle(r.title ?? "", rawUrl, domain);
    const snippet = cleanResourceSnippet(r.content);

    seenUrls.add(urlKey);
    domainCounts.set(domain, countForDomain + 1);
    curated.push({
      title,
      url: rawUrl,
      domain,
      kind,
      snippet,
    });

    if (curated.length >= limit) break;
  }

  return curated;
}

const VALID_KINDS = new Set<ExploreResourceKind>([
  "docs",
  "paper",
  "guide",
  "article",
  "interactive",
  "video",
]);

/** Map a Supabase `roadmap_resources` row into an ExploreResource view model. */
export function mapRoadmapResourceToExplore(row: {
  id: string;
  title: string;
  url: string;
  kind: string;
  duration_text: string | null;
}): ExploreResource {
  const domain = extractHostname(row.url) || "source";
  const normalizedKind = VALID_KINDS.has(row.kind as ExploreResourceKind)
    ? (row.kind as ExploreResourceKind)
    : classifyExploreKind(row.url, row.title);

  return {
    id: row.id,
    title: cleanResourceTitle(row.title, row.url, domain),
    url: row.url,
    domain,
    kind: normalizedKind,
    snippet: cleanResourceSnippet(row.duration_text),
  };
}
