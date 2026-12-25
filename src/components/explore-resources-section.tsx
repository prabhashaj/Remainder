import {
  ArrowUpRight,
  BookOpen,
  Compass,
  FlaskConical,
  Globe,
  GraduationCap,
  Newspaper,
  Play,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  EXPLORE_KIND_META,
  type ExploreResource,
  type ExploreResourceKind,
} from "@/lib/explore-resources";

function KindIcon({ kind, className }: { kind: ExploreResourceKind; className?: string }) {
  switch (kind) {
    case "docs":
      return <BookOpen className={className} />;
    case "paper":
      return <GraduationCap className={className} />;
    case "interactive":
      return <FlaskConical className={className} />;
    case "guide":
      return <Compass className={className} />;
    case "video":
      return <Play className={className} />;
    default:
      return <Newspaper className={className} />;
  }
}

export function ExploreResourcesSection({
  resources,
  topicLabel,
  loading = false,
  refreshing = false,
  onRefresh,
  className = "mt-12",
}: {
  resources: ExploreResource[];
  topicLabel?: string;
  loading?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
}) {
  if (!loading && resources.length === 0) return null;

  return (
    <section
      className={`font-sans rounded-3xl border border-border/80 bg-card/65 p-5 sm:p-7 shadow-soft backdrop-blur-sm ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
            <Compass className="size-4" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-foreground">
              Resources to Explore
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
              {topicLabel
                ? `Curated guides, papers, and references to go deeper on ${topicLabel}.`
                : "Curated guides, papers, and references to explore further."}
            </p>
          </div>
        </div>

        {onRefresh && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading || refreshing}
            className="press h-8 gap-1.5 rounded-xl px-3 text-xs text-muted-foreground hover:text-foreground"
            title="Find fresh sources for this topic"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin text-primary" : ""}`} />
            <span>{refreshing ? "Finding…" : "Refresh sources"}</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-36 animate-pulse rounded-2xl border border-border/60 bg-muted/40 p-4"
            >
              <div className="h-5 w-24 rounded-full bg-muted/80" />
              <div className="mt-3 h-4 w-4/5 rounded bg-muted/80" />
              <div className="mt-2 h-3 w-full rounded bg-muted/60" />
              <div className="mt-1.5 h-3 w-2/3 rounded bg-muted/60" />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resources.map((res) => {
            const meta = EXPLORE_KIND_META[res.kind] ?? EXPLORE_KIND_META.article;
            return (
              <a
                key={res.url}
                href={res.url}
                target="_blank"
                rel="noreferrer noopener"
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-background/75 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-background hover:shadow-lift"
              >
                {/* Top Metadata Strip */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      <KindIcon kind={res.kind} className="size-3" />
                      {meta.label}
                    </span>
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                  </div>

                  {/* Source Title */}
                  <h3 className="mt-3 font-display text-sm sm:text-[15px] font-semibold leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                    {res.title}
                  </h3>

                  {/* Excerpt / Description */}
                  {res.snippet && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                      {res.snippet}
                    </p>
                  )}
                </div>

                {/* Footer Domain & Action */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium">
                    <img
                      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(res.domain)}&sz=32`}
                      alt=""
                      loading="lazy"
                      className="size-3.5 rounded-xs shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                    <Globe className="size-3 shrink-0 opacity-60 hidden" />
                    <span className="truncate">{res.domain}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-primary/90 group-hover:text-primary">
                    {meta.cta}
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}
