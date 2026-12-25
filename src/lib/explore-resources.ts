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

export const VERIFIED_RESEARCH_DOMAINS = [
  "arxiv.org",
  "semanticscholar.org",
  "openreview.net",
  "aclanthology.org",
  "proceedings.mlr.press",
  "nature.com",
  "science.org",
  "stanford.edu",
  "mit.edu",
  "wikipedia.org",
  "anthropic.com",
  "openai.com",
  "deepmind.google",
  "research.google",
  "huggingface.co",
  "lilianweng.github.io",
  "distill.pub",
  "promptingguide.ai",
  "pytorch.org",
  "scikit-learn.org",
  "developer.mozilla.org",
  "learn.microsoft.com",
  "ibm.com",
  "cloudflare.com",
  "martinfowler.com",
] as const;

const BLOCKED_EXPLORE_DOMAINS = [
  "linkedin.com",
  "medium.com",
  "substack.com",
  "hashnode.dev",
  "dev.to",
  "quora.com",
  "reddit.com",
  "pinterest.com",
  "facebook.com",
  "twitter.com",
  "x.com",
  "instagram.com",
  "tiktok.com",
  "w3schools.com",
  "geeksforgeeks.org",
  "klu.ai",
  "promptise.com",
  "grasp.study",
] as const;

const TIER1_PAPER_DOMAINS = [
  "arxiv.org",
  "openreview.net",
  "aclanthology.org",
  "proceedings.mlr.press",
  "neurips.cc",
  "semanticscholar.org",
  "ieee.org",
  "acm.org",
  "nature.com",
  "science.org",
  "ncbi.nlm.nih.gov",
  "springer.com",
  "sciencedirect.com",
  "plos.org",
  "jmlr.org",
] as const;

const TIER2_DOCS_OR_LAB_DOMAINS = [
  "mitpress.mit.edu",
  "distill.pub",
  "lilianweng.github.io",
  "colah.github.io",
  "jalammar.github.io",
  "karpathy.github.io",
  "huyenchip.com",
  "promptingguide.ai",
  "developer.mozilla.org",
  "react.dev",
  "typescriptlang.org",
  "python.org",
  "pytorch.org",
  "tensorflow.org",
  "scikit-learn.org",
  "postgresql.org",
  "kubernetes.io",
  "rust-lang.org",
  "go.dev",
  "anthropic.com",
  "openai.com",
  "deepmind.google",
  "research.google",
  "ai.meta.com",
  "huggingface.co",
  "wikipedia.org",
  "britannica.com",
  "khanacademy.org",
] as const;

const TIER3_EDITORIAL_DOMAINS = [
  "martinfowler.com",
  "engineering.fb.com",
  "netflixtechblog.com",
  "aws.amazon.com",
  "cloud.google.com",
  "learn.microsoft.com",
  "ibm.com",
  "cloudflare.com",
  "realpython.com",
  "oreilly.com",
  "quantamagazine.org",
  "scientificamerican.com",
  "mittechnologyreview.com",
] as const;

function matchesDomain(host: string, target: string): boolean {
  return host === target || host.endsWith(`.${target}`);
}

/**
 * Authority score for learning resources:
 *  100 = peer-reviewed / preprint research papers
 *   80 = universities (.edu/.ac.uk), official docs, and research labs
 *   55 = established engineering/scientific editorial publications
 *   -1 = unverified personal blogs, social posts, or SEO wrappers
 */
export function getExploreAuthorityScore(url: string): number {
  const host = extractHostname(url);
  if (!host) return -1;
  const lowerUrl = url.toLowerCase();

  if (BLOCKED_EXPLORE_DOMAINS.some((d) => matchesDomain(host, d))) {
    return -1;
  }
  if (matchesDomain(host, "github.com") && lowerUrl.includes("/blob/")) {
    return -1;
  }
  if (TIER1_PAPER_DOMAINS.some((d) => matchesDomain(host, d))) {
    return 100;
  }
  if (
    host.endsWith(".edu") ||
    host.endsWith(".ac.uk") ||
    host.startsWith("docs.") ||
    TIER2_DOCS_OR_LAB_DOMAINS.some((d) => matchesDomain(host, d))
  ) {
    return 80;
  }
  if (TIER3_EDITORIAL_DOMAINS.some((d) => matchesDomain(host, d))) {
    return 55;
  }
  return 0;
}

export function isVerifiedExploreUrl(url: string): boolean {
  return getExploreAuthorityScore(url) >= 50;
}

/** Curate strictly 2-3 verified high-authority learning sources (research papers & top articles). */
export function curateExploreResources(
  results: Array<{ title?: string; url?: string; domain?: string; content?: string }>,
  limit = 3,
): ExploreResource[] {
  const cap = Math.max(1, Math.min(3, limit));
  const seenUrls = new Set<string>();
  const domainCounts = new Map<string, number>();
  const candidates: Array<{ item: ExploreResource; score: number; order: number }> = [];

  results.forEach((r, idx) => {
    const rawUrl = (r.url ?? "").trim();
    if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) return;

    const domain = (r.domain?.trim() || extractHostname(rawUrl)).replace(/^www\./i, "").toLowerCase();
    if (!domain) return;

    const kind = classifyExploreKind(rawUrl, r.title ?? "");
    if (kind === "video") return;

    const authority = getExploreAuthorityScore(rawUrl);
    if (authority < 50) return;

    const urlKey = normalizeUrlKey(rawUrl);
    if (seenUrls.has(urlKey)) return;
    seenUrls.add(urlKey);

    const title = cleanResourceTitle(r.title ?? "", rawUrl, domain);
    const snippet = cleanResourceSnippet(r.content);

    candidates.push({
      item: { title, url: rawUrl, domain, kind, snippet },
      score: authority,
      order: idx,
    });
  });

  candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.order - b.order));

  const curated: ExploreResource[] = [];
  for (const c of candidates) {
    if ((domainCounts.get(c.item.domain) ?? 0) >= 1) continue;
    domainCounts.set(c.item.domain, 1);
    curated.push(c.item);
    if (curated.length >= cap) break;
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
