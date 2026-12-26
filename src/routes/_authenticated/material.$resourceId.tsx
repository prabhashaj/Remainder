import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ClientOnly } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  FileText,
  Highlighter,
  Loader2,
  Play,
  RefreshCw,
  Sparkle,
  Timer,
  Trash2,
} from "lucide-react";
import { Suspense, lazy, useEffect, useState } from "react";
import { toast } from "sonner";

import { MessageResponse } from "@/components/ai-elements/message";
import { useFocusTimer } from "@/components/focus-timer";
import { MaterialTutor } from "@/components/study/material-tutor";
import { VideoNotes } from "@/components/study/video-notes";
import { Button } from "@/components/ui/button";
import { WhiteboardStudioPlayer } from "@/components/whiteboard-player";
import {
  WhiteboardStoryboardSchema,
  type WhiteboardStoryboard,
} from "@/lib/whiteboard-schema";
import {
  createHighlight,
  deleteHighlight,
  fetchHighlights,
  fetchStudyResource,
  signedMaterialUrl,
  updateStudyResource,
} from "@/lib/study";
import { extractYouTubeId } from "@/lib/youtube";
import {
  summarizeMaterial,
  generateNotebookFromTranscript,
  saveExtractedTextFn,
  debugTranscriptFn,
} from "@/lib/study.functions";

const PdfReader = lazy(() => import("@/components/study/pdf-reader"));

export const Route = createFileRoute("/_authenticated/material/$resourceId")({
  head: () => ({
    meta: [
      { title: "Material — Remispace" },
      {
        name: "description",
        content: "Read, highlight and question your own study material without leaving Remispace.",
      },
      { property: "og:title", content: "Material — Remispace" },
      {
        property: "og:description",
        content: "Annotate documents and videos, then ask Remi about them.",
      },
    ],
  }),
  component: MaterialPage,
});

function MaterialPage() {
  const { resourceId } = Route.useParams();
  const qc = useQueryClient();
  const { start: startTimer } = useFocusTimer();
  const runSummary = useServerFn(summarizeMaterial);
  const runNotebook = useServerFn(generateNotebookFromTranscript);
  const runSaveText = useServerFn(saveExtractedTextFn);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [showPasteTranscript, setShowPasteTranscript] = useState(false);
  const [pastedTranscript, setPastedTranscript] = useState("");

  const { data: resource, isLoading } = useQuery({
    queryKey: ["study-resource", resourceId],
    queryFn: () => fetchStudyResource(resourceId),
  });
  const { data: highlights = [] } = useQuery({
    queryKey: ["highlights", resourceId],
    queryFn: () => fetchHighlights(resourceId),
  });

  const storagePath = resource?.storage_path ?? null;
  const [urlError, setUrlError] = useState(false);

  useEffect(() => {
    if (!storagePath) return;
    let alive = true;
    setUrlError(false);
    void signedMaterialUrl(storagePath)
      .then((url) => {
        if (alive) setSignedUrl(url);
      })
      .catch((err) => {
        console.error("Failed to load material URL:", err);
        if (alive) setUrlError(true);
      });
    return () => {
      alive = false;
    };
  }, [storagePath]);

  const addHighlight = useMutation({
    mutationFn: ({ page, quote }: { page: number; quote: string }) =>
      createHighlight({ resource_id: resourceId, page, quote }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["highlights", resourceId] }),
  });
  const removeHighlight = useMutation({
    mutationFn: deleteHighlight,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["highlights", resourceId] }),
  });
  const saveText = useMutation({
    mutationFn: ({ text, pages }: { text: string; pages: number }) =>
      runSaveText({ data: { resourceId, text, pages } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["study-resource", resourceId] }),
  });
  const [debugResult, setDebugResult] = useState<{
    success: boolean;
    videoId: string;
    segments: number;
    chars: number;
    error: string | null;
    debugLog: string[];
    ms: number;
    nodeVersion: string;
  } | null>(null);

  const summarize = useMutation({
    mutationFn: (force: boolean) => runSummary({ data: { resourceId, force } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["study-resource", resourceId] }),
  });
  const runDebugTranscript = useServerFn(debugTranscriptFn);
  const debugTranscript = useMutation({
    mutationFn: (vid: string) => runDebugTranscript({ data: { videoId: vid } }),
    onSuccess: (result) => {
      setDebugResult(result);
      const msg = `videoId=${result.videoId} | Node ${result.nodeVersion} | ${result.ms}ms | segments=${result.segments} | chars=${result.chars} | error=${result.error ?? "none"}`;
      if (result.success) {
        toast.success(`Transcript OK! ${result.segments} segments`, { description: msg, duration: 15000 });
      } else {
        toast.error(`Transcript failed`, { description: msg, duration: 30000 });
      }
    },
    onError: (err: Error) => toast.error(`Debug call failed: ${err.message}`),
  });

  const notebook = useMutation({
    mutationFn: () => {
      const vid = resource?.url ? extractYouTubeId(resource.url) : null;
      if (!vid) throw new Error("Not a YouTube video");
      return runNotebook({
        data: { videoId: vid, resourceId, title: resource?.title ?? "Video" },
      });
    },
    onSuccess: (result) => {
      if (result.success) {
        toast.success("Notebook created!", {
          action: result.pageId
            ? {
                label: "Open notebook",
                onClick: () => {
                  window.location.href = `/page/${result.pageId}`;
                },
              }
            : undefined,
        });
        void qc.invalidateQueries({ queryKey: ["pages"] });
        void qc.invalidateQueries({ queryKey: ["study-resources"] });
      } else {
        toast.error(result.error ?? "Failed to generate notebook");
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-12 text-sm text-muted-foreground">
        Loading material…
      </div>
    );
  }

  if (!resource) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        <p className="text-sm text-muted-foreground">This material no longer exists.</p>
        <Button asChild className="press mt-4 rounded-2xl">
          <Link to="/study">Back to Study Place</Link>
        </Button>
      </div>
    );
  }

  const isWhiteboardVideo =
    resource.mime_type === "application/vnd.remispace.whiteboard+json";
  let whiteboardStoryboard: WhiteboardStoryboard | null = null;
  if (isWhiteboardVideo && resource.extracted_text) {
    try {
      const parsed = JSON.parse(resource.extracted_text) as {
        storyboard?: unknown;
      };
      const check = WhiteboardStoryboardSchema.safeParse(
        parsed?.storyboard ?? parsed,
      );
      if (check.success) whiteboardStoryboard = check.data;
    } catch {
      whiteboardStoryboard = null;
    }
  }

  const videoId = isWhiteboardVideo
    ? null
    : extractYouTubeId(resource.url) ??
      extractYouTubeId(resource.title) ??
      (resource.kind === "video" && resource.url && !resource.url.startsWith("/")
        ? resource.url.trim()
        : null);
  const isPdf = Boolean(resource.storage_path);
  const summaryError = summarize.data && !summarize.data.success ? summarize.data.error : null;

  return (
    <div className="mx-auto max-w-4xl px-5 pb-32 pt-8 sm:px-8">
      <Link
        to="/study"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to Study Place
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {resource.title}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 font-medium capitalize">
              {videoId ? (
                <span className="flex items-center gap-1">
                  <Play className="size-3 text-primary" /> Video
                </span>
              ) : isPdf ? (
                <span className="flex items-center gap-1">
                  <FileText className="size-3 text-primary" /> PDF
                </span>
              ) : (
                resource.kind
              )}
            </span>
            {resource.page_count && <span>· {resource.page_count} pages</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="press gap-1.5 rounded-2xl text-xs"
            onClick={() => startTimer(25)}
          >
            <Timer className="size-3.5" /> Focus
          </Button>
          {resource.url && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="press gap-1.5 rounded-2xl text-xs"
            >
              <a href={resource.url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" /> Open source
              </a>
            </Button>
          )}
        </div>
      </div>

      <section className="card-soft mt-6 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold uppercase tracking-wide text-primary">
            Before you commit
          </h2>
          <div className="flex items-center gap-2">
            {videoId && (
              <Button
                variant="outline"
                size="sm"
                className="press gap-1.5 rounded-2xl text-sm font-medium"
                onClick={() => notebook.mutate()}
                disabled={notebook.isPending}
              >
                {notebook.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <BookOpen className="size-4" />
                )}
                {notebook.isPending ? "Generating…" : "Generate notebook"}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="press gap-1.5 rounded-2xl text-sm font-medium"
              onClick={() => summarize.mutate(true)}
              disabled={summarize.isPending}
            >
              <RefreshCw className={`size-4 ${summarize.isPending ? "animate-spin" : ""}`} />
              {resource.summary ? "Refresh brief" : "Summarize"}
            </Button>
          </div>
        </div>
        {summarize.isPending ? (
          <p className="mt-4 flex items-center gap-2 text-base text-muted-foreground">
            <Sparkle className="size-5 animate-pulse text-primary" /> Reading it for you…
          </p>
        ) : resource.summary ? (
          <div className="mt-4 font-serif text-base leading-relaxed">
            <MessageResponse>{resource.summary}</MessageResponse>
          </div>
        ) : summaryError ? (
          <div className="mt-4 space-y-2">
            <p className="text-sm text-destructive">{summaryError}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                className="press rounded-xl text-xs"
                onClick={() => summarize.mutate(true)}
              >
                Try again
              </Button>
              {videoId && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="press rounded-xl text-xs"
                    onClick={() => setShowPasteTranscript(!showPasteTranscript)}
                  >
                    Paste transcript
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="press rounded-xl text-xs text-muted-foreground"
                    onClick={() => debugTranscript.mutate(videoId)}
                    disabled={debugTranscript.isPending}
                  >
                    {debugTranscript.isPending ? "Testing…" : "Test transcript"}
                  </Button>
                </>
              )}
            </div>
            {showPasteTranscript && (
              <div className="mt-3 p-4 rounded-2xl bg-card border border-border shadow-sm space-y-3">
                <p className="text-xs font-semibold text-foreground">
                  Paste transcript from YouTube ("Show transcript" on YouTube):
                </p>
                <textarea
                  value={pastedTranscript}
                  onChange={(e) => setPastedTranscript(e.target.value)}
                  placeholder="Paste the full transcript or captions text here..."
                  className="w-full h-32 rounded-xl border border-input bg-background p-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-xl text-xs"
                    onClick={() => setShowPasteTranscript(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 rounded-xl text-xs"
                    disabled={!pastedTranscript.trim() || saveText.isPending}
                    onClick={async () => {
                      await saveText.mutateAsync({ text: pastedTranscript.trim(), pages: 1 });
                      setShowPasteTranscript(false);
                      setPastedTranscript("");
                      summarize.mutate(true);
                    }}
                  >
                    {saveText.isPending ? "Saving…" : "Save & Summarize"}
                  </Button>
                </div>
              </div>
            )}
            {debugResult && (
              <div className="mt-3 p-3 rounded-xl bg-muted/60 border border-border text-xs font-mono space-y-1">
                <p className="font-bold text-foreground">
                  Diagnostic Result ({debugResult.success ? "SUCCESS" : "FAILED"} in {debugResult.ms}ms):
                </p>
                <p>Node: {debugResult.nodeVersion} | Segments: {debugResult.segments} | Chars: {debugResult.chars}</p>
                {debugResult.error && <p className="text-destructive">Error: {debugResult.error}</p>}
                {debugResult.debugLog.length > 0 && (
                  <div className="mt-2 space-y-0.5 max-h-40 overflow-y-auto text-muted-foreground">
                    {debugResult.debugLog.map((line, idx) => (
                      <div key={idx}>› {line}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="mt-3 text-base text-muted-foreground">
            Get key points in seconds before reading or watching the whole thing.
          </p>
        )}
      </section>

      {whiteboardStoryboard ? (
        <section className="mt-8 space-y-4">
          <ClientOnly
            fallback={
              <p className="py-12 text-center text-base text-muted-foreground">
                Loading whiteboard player…
              </p>
            }
          >
            <WhiteboardStudioPlayer storyboard={whiteboardStoryboard} />
          </ClientOnly>
        </section>
      ) : videoId ? (
        <section className="mt-8">
          <VideoNotes resourceId={resource.id} videoId={videoId} title={resource.title} />
        </section>
      ) : isPdf ? (
        <section className="mt-8">
          <ClientOnly
            fallback={
              <p className="py-12 text-center text-base text-muted-foreground">Preparing reader…</p>
            }
          >
            <Suspense
              fallback={
                <p className="py-12 text-center text-base text-muted-foreground">
                  Preparing reader…
                </p>
              }
            >
              {signedUrl ? (
                <PdfReader
                  fileUrl={signedUrl}
                  highlights={highlights}
                  onHighlight={(page, quote) => addHighlight.mutate({ page, quote })}
                  onText={(text, pages) => {
                    if (!resource.extracted_text) saveText.mutate({ text, pages });
                  }}
                />
              ) : urlError ? (
                <div className="card-soft p-8 text-center">
                  <p className="text-base text-muted-foreground">
                    Unable to load document preview. You can open or download it directly.
                  </p>
                  {resource.url && (
                    <Button asChild className="press mt-4 rounded-2xl text-base">
                      <a href={resource.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-4" /> Open Document
                      </a>
                    </Button>
                  )}
                </div>
              ) : (
                <p className="py-12 text-center text-base text-muted-foreground">
                  Preparing reader…
                </p>
              )}
            </Suspense>
          </ClientOnly>
        </section>
      ) : resource.url ? (
        <section className="mt-8 space-y-4">
          <div className="card-soft overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-3">
              <span className="truncate text-sm font-medium text-muted-foreground">
                {resource.url}
              </span>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 rounded-xl text-xs"
              >
                <a href={resource.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" /> Open in new tab
                </a>
              </Button>
            </div>
            <iframe
              src={resource.url}
              title={resource.title}
              className="h-[550px] w-full border-0 bg-background"
              sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
            />
          </div>
        </section>
      ) : null}

      {isPdf && (
        <section className="mt-10">
          <h2 className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wide text-primary">
            <Highlighter className="size-5" /> Your highlights
          </h2>
          <ul className="mt-3 space-y-3">
            {highlights.map((h) => (
              <li
                key={h.id}
                className="flex items-start gap-3 rounded-2xl border border-border px-4 py-3.5 bg-amber-500/5 dark:bg-amber-500/10"
              >
                <span className="rounded-xl bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                  p.{h.page}
                </span>
                <p className="min-w-0 flex-1 text-base leading-relaxed text-foreground">
                  {h.quote}
                </p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete highlight"
                  onClick={() => removeHighlight.mutate(h.id)}
                  className="rounded-xl text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
            {highlights.length === 0 && (
              <li className="rounded-2xl bg-muted/50 px-4 py-6 text-center text-base text-muted-foreground">
                Select any text in the document to turn it into a searchable light-yellow highlight
                note.
              </li>
            )}
          </ul>
        </section>
      )}

      <div className="mt-10">
        <MaterialTutor resourceId={resource.id} />
      </div>
    </div>
  );
}
