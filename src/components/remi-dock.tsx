import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import type { UIMessage } from "ai";
import { MessageCircle, Maximize2, Plus, Sparkle, X } from "lucide-react";
import { useEffect, useState } from "react";

import { RemiChat } from "@/components/remi-chat";
import { Button } from "@/components/ui/button";
import { createThread, fetchNormalizedThreadMessages } from "@/lib/db";
import { useTopicContext } from "@/lib/topic-context";
import {
  ACTIVE_THREAD_CHANGE_EVENT,
  getStoredActiveThreadId,
  setStoredActiveThreadId,
} from "@/lib/thread-storage";
import { supabase } from "@/integrations/supabase/client";

/** Shared thread bootstrap so the dock, dashboard panel, and full conversations share active chat. */
function useDockThread(enabled = true) {
  const qc = useQueryClient();
  const [threadId, setThreadId] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let unmounted = false;

    async function initThread() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const userId = sessionData.session?.user?.id;
        if (!userId) return;

        const stored = getStoredActiveThreadId(userId);

        if (stored) {
          const { data: existing } = await supabase
            .from("chat_threads")
            .select("id")
            .eq("id", stored)
            .eq("user_id", userId)
            .maybeSingle();

          if (existing && !unmounted) {
            setThreadId(existing.id);
            return;
          }
        }

        // Fallback: pick user's latest thread if available
        const { data: latest } = await supabase
          .from("chat_threads")
          .select("id")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .limit(1);

        if (latest && latest.length > 0 && latest[0] && !unmounted) {
          const validId = latest[0].id;
          setStoredActiveThreadId(userId, validId);
          setThreadId(validId);
          return;
        }

        // Otherwise create fresh thread
        const thread = await createThread();
        if (!unmounted) {
          setStoredActiveThreadId(userId, thread.id);
          setThreadId(thread.id);
          void qc.invalidateQueries({ queryKey: ["threads"] });
        }
      } catch (e) {
        console.error("Failed to initialize dock thread:", e);
      }
    }

    void initThread();

    function handleActiveChange(e: Event) {
      const detail = (e as CustomEvent<{ threadId?: string | null }>).detail;
      if (detail && typeof detail.threadId === "string") {
        setThreadId(detail.threadId);
      }
    }

    window.addEventListener(ACTIVE_THREAD_CHANGE_EVENT, handleActiveChange);
    return () => {
      unmounted = true;
      window.removeEventListener(ACTIVE_THREAD_CHANGE_EVENT, handleActiveChange);
    };
  }, [qc, enabled]);

  async function startFresh() {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      const thread = await createThread();
      setStoredActiveThreadId(userId, thread.id);
      setThreadId(thread.id);
      void qc.invalidateQueries({ queryKey: ["threads"] });
      return thread.id;
    } catch (e) {
      console.error("Failed to start fresh thread:", e);
      return null;
    }
  }

  return { threadId, startFresh };
}

function RemiHeader({
  threadId,
  onNew,
  right,
}: {
  threadId: string | null;
  onNew: () => void;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-5 pt-4 pb-1">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15">
        <Sparkle className="size-5 text-primary" />
      </span>
      <span className="font-display text-lg font-bold">Remi</span>
      <div className="flex-1" />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="New conversation"
        className="rounded-xl text-muted-foreground"
        onClick={onNew}
      >
        <Plus className="size-5" />
      </Button>
      {threadId && (
        <Button
          asChild
          variant="ghost"
          size="icon-sm"
          aria-label="Open full chat"
          className="rounded-xl text-muted-foreground"
        >
          <Link to="/conversation/$threadId" params={{ threadId }} search={{}}>
            <Maximize2 className="size-5" />
          </Link>
        </Button>
      )}
      {right}
    </div>
  );
}

/**
 * Floating chatbot bubble available on every workspace page except the
 * dashboard (which hosts a full-size Remi panel in its main section).
 */
export function RemiDock() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname.startsWith("/conversation") || pathname.startsWith("/dashboard")) return null;
  return <RemiDockInner />;
}

export const OPEN_REMI_DOCK_EVENT = "remispace:open-remi";

function RemiDockInner() {
  const { topic } = useTopicContext();
  const [open, setOpen] = useState(false);
  const [frameSuggestion, setFrameSuggestion] = useState<string | null>(null);
  const { threadId, startFresh } = useDockThread(open);

  useEffect(() => {
    function handleOpenRemi(e: Event) {
      const detail = (e as CustomEvent<{ prompt?: string }>).detail;
      if (detail?.prompt) {
        setFrameSuggestion(detail.prompt);
      }
      setOpen(true);
    }
    window.addEventListener(OPEN_REMI_DOCK_EVENT, handleOpenRemi);
    return () => window.removeEventListener(OPEN_REMI_DOCK_EVENT, handleOpenRemi);
  }, []);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Chat with Remi"
        className="press fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 flex size-13 md:size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_18px_40px_-16px_hsl(var(--foreground)/0.5)] transition-transform hover:scale-105"
      >
        <MessageCircle className="size-6" />
      </button>
    );
  }

  return (
    <div className="fixed inset-x-2 bottom-20 top-16 sm:inset-auto sm:bottom-6 sm:right-6 z-40 flex sm:max-h-[min(78vh,760px)] sm:w-[min(calc(100vw-2.5rem),480px)] flex-col overflow-hidden rounded-[28px] border border-border/70 bg-card/98 shadow-[0_24px_60px_-24px_hsl(var(--foreground)/0.4)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-4 duration-200">
      <RemiHeader
        threadId={threadId}
        onNew={() => void startFresh()}
        right={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close Remi"
            className="rounded-xl text-muted-foreground"
            onClick={() => setOpen(false)}
          >
            <X className="size-5" />
          </Button>
        }
      />
      {threadId ? (
        <DockChat threadId={threadId} topic={topic} extraSuggestion={frameSuggestion} />
      ) : (
        <div className="px-5 py-6 text-base text-muted-foreground">Waking Remi up…</div>
      )}
    </div>
  );
}

/** Inline, roomy Remi workspace for the dashboard's main column. */
export function RemiPanel({ className = "" }: { className?: string }) {
  const { topic } = useTopicContext();
  const { threadId, startFresh } = useDockThread();

  return (
    <section
      className={`card-soft flex h-[420px] sm:h-[min(68vh,660px)] flex-col overflow-hidden p-0 ${className}`}
    >
      <RemiHeader threadId={threadId} onNew={() => void startFresh()} />
      {threadId ? (
        <DockChat threadId={threadId} topic={topic} />
      ) : (
        <div className="px-5 py-6 text-base text-muted-foreground">Waking Remi up…</div>
      )}
    </section>
  );
}

function DockChat({
  threadId,
  topic,
  extraSuggestion,
}: {
  threadId: string;
  topic: { itemId: string; label: string } | null;
  extraSuggestion?: string | null | undefined;
}) {
  const { data: messages = [], isLoading } = useQuery({
    queryKey: ["thread-messages", threadId],
    queryFn: () => fetchNormalizedThreadMessages(threadId),
    enabled: Boolean(threadId),
    staleTime: 10_000,
  });

  if (isLoading) {
    return <div className="px-5 py-6 text-sm text-muted-foreground">Loading…</div>;
  }

  const initial = messages;
  const baseSuggestions = [
    "Create a roadmap to learn Agentic AI",
    "Explain what is photosynthesis",
  ];
  const suggestions = extraSuggestion
    ? [extraSuggestion, ...baseSuggestions.slice(0, 1)]
    : baseSuggestions;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {extraSuggestion && (
        <div className="mx-4 mt-2 flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/8 px-3 py-1.5 text-xs text-foreground">
          <span className="truncate font-medium">{extraSuggestion}</span>
        </div>
      )}
      <RemiChat
        key={threadId}
        threadId={threadId}
        initialMessages={initial}
        compact
        topic={topic}
        suggestions={suggestions}
      />
    </div>
  );
}
