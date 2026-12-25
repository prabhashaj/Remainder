import { ArrowUpRight, BookmarkPlus, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cleanResourceTitle, type ExploreResource } from "@/lib/explore-resources";

export function ExploreResourcesSection({
  resources,
  loading = false,
  refreshing = false,
  savedUrls,
  onRefresh,
  onSaveToLibrary,
  className = "mt-10",
}: {
  resources: ExploreResource[];
  loading?: boolean;
  refreshing?: boolean;
  savedUrls?: Set<string>;
  onRefresh?: () => void;
  onSaveToLibrary?: (resource: ExploreResource, cleanTitle: string) => Promise<void> | void;
  className?: string;
}) {
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [justSavedUrls, setJustSavedUrls] = useState<Set<string>>(new Set());

  if (!loading && resources.length === 0) return null;

  const handleSave = async (res: ExploreResource, displayTitle: string) => {
    if (!onSaveToLibrary || savingUrl === res.url) return;
    setSavingUrl(res.url);
    try {
      await onSaveToLibrary(res, displayTitle);
      setJustSavedUrls((prev) => new Set(prev).add(res.url.trim().toLowerCase()));
    } finally {
      setSavingUrl(null);
    }
  };

  return (
    <section className={`font-sans ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-primary">
          Resources to Explore
        </h2>

        {onRefresh && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading || refreshing}
            className="h-7 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
            title="Find fresh sources for this topic"
          >
            <RefreshCw className={`size-3 ${refreshing ? "animate-spin text-primary" : ""}`} />
            <span>{refreshing ? "Updating…" : "Refresh"}</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div className="mt-3 divide-y divide-border/50 border-y border-border/50">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-3">
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted/70" />
              <div className="h-3.5 w-24 animate-pulse rounded bg-muted/50" />
            </div>
          ))}
        </div>
      ) : (
        <ol className="mt-3 divide-y divide-border/50 border-y border-border/50">
          {resources.map((res, idx) => {
            const displayTitle = cleanResourceTitle(res.title, res.url, res.domain);
            const normUrl = res.url.trim().toLowerCase();
            const isSaved = Boolean(savedUrls?.has(normUrl) || justSavedUrls.has(normUrl));
            const isSaving = savingUrl === res.url;

            return (
              <li
                key={res.url}
                className="flex items-center justify-between gap-3 py-3"
              >
                <a
                  href={res.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group flex min-w-0 flex-1 items-baseline gap-3 transition-colors"
                >
                  <span className="shrink-0 font-mono text-xs text-muted-foreground/70">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 text-sm sm:text-[15px] font-medium text-foreground underline-offset-4 group-hover:text-primary group-hover:underline">
                    {displayTitle}
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground/70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                </a>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {res.domain}
                  </span>

                  {onSaveToLibrary && (
                    <button
                      type="button"
                      onClick={() => void handleSave(res, displayTitle)}
                      disabled={isSaved || isSaving}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                        isSaved
                          ? "text-emerald-500 cursor-default"
                          : "text-muted-foreground hover:bg-muted/70 hover:text-primary cursor-pointer"
                      }`}
                      title={isSaved ? "Saved in Library" : "Add to Library"}
                      aria-label={isSaved ? "Saved in Library" : `Add ${displayTitle} to Library`}
                    >
                      {isSaving ? (
                        <Loader2 className="size-3.5 animate-spin text-primary" />
                      ) : isSaved ? (
                        <CheckCircle2 className="size-3.5" />
                      ) : (
                        <BookmarkPlus className="size-3.5" />
                      )}
                      <span>{isSaved ? "Saved" : "Save"}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
