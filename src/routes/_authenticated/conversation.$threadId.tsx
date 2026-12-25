import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { RemiChat } from "@/components/remi-chat";
import { fetchNormalizedThreadMessages, fetchThreads } from "@/lib/db";
import { setStoredActiveThreadId } from "@/lib/thread-storage";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/conversation/$threadId")({
  head: () => ({
    meta: [
      { title: "Conversation — Remispace" },
      {
        name: "description",
        content: "Chat with Remi to plan roadmaps, shape goals and stay encouraged.",
      },
      { property: "og:title", content: "Conversation — Remispace" },
      {
        property: "og:description",
        content: "Threaded conversations with Remi inside Remispace.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { seed?: string } =>
    typeof search["seed"] === "string" && search["seed"] ? { seed: search["seed"] } : {},
  component: ConversationThread,
});

function ConversationThread() {
  const { threadId } = Route.useParams();
  const { seed } = Route.useSearch();
  const navigate = useNavigate();

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      const userId = data.session?.user?.id;
      if (userId && threadId) {
        setStoredActiveThreadId(userId, threadId);
      }
    });
  }, [threadId]);

  const { data: threads = [] } = useQuery({
    queryKey: ["threads"],
    queryFn: fetchThreads,
    staleTime: 30000,
  });

  const currentThread = threads.find((t) => t.id === threadId);
  const threadTitle = currentThread?.title || "Conversation";

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ["thread-messages", threadId],
    queryFn: () => fetchNormalizedThreadMessages(threadId),
    staleTime: 5000,
  });

  if (isLoading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] sm:h-[calc(100vh-4rem)] flex-col">
      <div className="min-h-0 flex-1">
        <RemiChat
          key={threadId}
          threadId={threadId}
          threadTitle={threadTitle}
          initialMessages={messages}
          seed={seed}
          suggestions={[
            "Create a roadmap to learn Agentic AI",
            "Explain quantum entanglement with simple analogies",
            "Summarize my uploaded study materials",
            "Help me plan my tasks and study goals for this week",
          ]}
          onSeedConsumed={() =>
            navigate({
              to: "/conversation/$threadId",
              params: { threadId },
              search: {},
              replace: true,
            })
          }
        />
      </div>
    </div>
  );
}
