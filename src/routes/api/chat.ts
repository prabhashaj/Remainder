export const maxDuration = 300;

import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  tool,
  generateId,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";
import { nanoid } from "nanoid";
import { z } from "zod";

import { createAiGatewayProvider, getAiApiKey, getAiModelName, getAiProviderOptions, getResearchModelName } from "@/lib/ai-gateway.server";
import { extractPdfTextServer } from "@/lib/pdf-parser.server";
import { saveDocumentTextAndEmbed } from "@/lib/document-processor.server";
import { checkRateLimit, checkPlanUsage, handleRateLimitError } from "@/lib/rate-limit.server";
import { log } from "@/lib/logger.server";
import { getRemainingLimitsServer } from "@/lib/limits";
import { normalizeUIMessage } from "@/lib/db";
import type { Database } from "@/integrations/supabase/types";

import { getTasksAndGoalsTools } from "@/lib/chat-tools/tasks-and-goals";
import { getRoadmapTools } from "@/lib/chat-tools/roadmap";
import { getResearchTools } from "@/lib/chat-tools/research";
import { getDocumentTools } from "@/lib/chat-tools/documents";
import { getNotebookTools } from "@/lib/chat-tools/notebook";
import { getSystemTools } from "@/lib/chat-tools/system";
import {
  analyzePromptIntent,
  assessRoadmapPromptReadiness,
  OFF_TOPIC_REFUSAL_MESSAGE,
} from "@/lib/agent-guardrails";
import { classifyQueryRouting } from "@/lib/agents/router.server";

const SYSTEM_PROMPT = `You are Remi, a focused AI tutor, research partner, and study workspace assistant inside Remispace.

Scope & Safety Guardrail (STRICT):
- ONLY engage with:
  1. Education, studying, academic subjects, STEM, coding, languages, writing, career skills, and technical or scientific research.
  2. Workspace productivity: tasks, goals, milestones, study schedules, roadmaps, flashcards, quizzes, study notebooks, and uploaded study materials.
  3. Polite greetings, thank-yous, or questions about how Remispace works.
- POLITELY DECLINE anything clearly outside education, research, or study productivity (such as celebrity gossip, dating advice, betting/gambling, game cheats/cracks, NSFW content, harmful exploits, or unrelated entertainment chit-chat) and invite the user back to a learning or research topic.

Core Rules:
1. Tone: Warm, clear, direct, and structured across any subject.
2. NO EMOJIS: Never use emojis anywhere in responses, headings, or markdown.
3. Math & Code: Format formulas/variables in LaTeX ($inline$ or $$block$$). Wrap code in fenced markdown blocks with language tags.
4. Grounding: Never fabricate links, citations, image URLs, YouTube links, or facts from external sources. Append a '### Sources' section with links when using web/paper search.
5. Intent-Driven Media:
   - Only include images (\`![caption](image_url)\` via \`searchPhotos\`) or videos (via \`searchVideos\` in a \`### Recommended Videos\` section) when the prompt intent calls for visual diagrams or video tutorials, or when explicitly requested.
   - For text-only Q&A, greetings, short definitions, or workspace actions, answer cleanly WITHOUT adding unrequested images or videos.
6. Roadmaps:
   - NEVER guess or invent a generic placeholder topic (like "General Study") if the user has not told you what specific topic or skill they want to learn. Ask what they want to learn first!
   - When a specific topic IS named, if their experience level (beginner, intermediate, or advanced) and goal are NOT yet known (and they didn't explicitly ask to skip questions), ask 2-3 brief, focused diagnostic questions BEFORE calling \`createRoadmap\`.
   - Once you have their topic plus experience level/goal (or they ask to generate immediately for a named topic), call \`createRoadmap\` passing the exact \`topic\`, \`experience_level\`, \`end_goal\`, and \`time_commitment\`. Intermediate roadmaps always include a smooth foundation bridge phase rather than skipping basics abruptly.
7. Tools: Use available tools purposefully (\`searchPhotos\`, \`searchVideos\`, \`readDocument\`, \`saveMemory\`, and \`deepResearch\` only when Deep Research Mode is active).`;

type ChatBody = {
  messages?: unknown;
  threadId?: unknown;
  topicItemId?: unknown;
  activePageId?: unknown;
  deepResearch?: boolean;
  attachments?: { filename: string; mimeType: string; dataUrl: string }[];
  uploadedDocuments?: { resourceId: string; filename: string; title: string; kind: string }[];
};

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function buildUserContext(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
): Promise<string> {
  const now = new Date();
  const todayStr = fmtDate(now);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    { data: tasks },
    { data: goals },
    { data: roadmaps },
    { data: roadmapItems },
    { data: moods },
    { data: focusSessions },
    { data: memories },
    { data: studyResources },
    { data: milestonesData },
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select("id,title,done,due_date,created_at,roadmap_id")
      .eq("user_id", userId)
      .eq("done", false)
      .limit(15),
    supabase
      .from("goals")
      .select("id,title,progress,status,target_date,created_at")
      .eq("user_id", userId)
      .limit(10),
    supabase
      .from("roadmaps")
      .select("id,topic,goal_id,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("roadmap_items")
      .select("id,roadmap_id,title,done,updated_at,created_at")
      .eq("user_id", userId)
      .limit(60),
    supabase
      .from("journal_entries")
      .select("mood,day")
      .eq("user_id", userId)
      .order("day", { ascending: false })
      .limit(7),
    supabase
      .from("focus_sessions")
      .select("minutes,counted_minutes,created_at")
      .eq("user_id", userId)
      .gte("created_at", thirtyDaysAgo.toISOString()),
    supabase
      .from("agent_memories")
      .select("content,category,importance")
      .eq("user_id", userId)
      .not("category", "in", "(flashcard,quiz,quiz_attempt)")
      .order("importance", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("study_resources")
      .select("id,title,kind,status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("milestones")
      .select("id,goal_id,title,done")
      .eq("user_id", userId)
      .order("position", { ascending: true })
      .limit(30),
  ]);

  const lines: string[] = [];

  if (memories && memories.length > 0) {
    const cleanMemories = memories.filter((m) => {
      const trimmed = (m.content || "").trim();
      return !trimmed.startsWith("{") && !trimmed.startsWith("[");
    });
    if (cleanMemories.length > 0) {
      lines.push("## User Profile & Preferences");
      for (const m of cleanMemories) {
        lines.push(`- [${m.category || "fact"}] ${m.content.slice(0, 200)}`);
      }
      lines.push("");
    }
  }

  lines.push("## Workspace Context");
  const utcIso = now.toISOString();
  const istTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(now);
  lines.push(`- Current time: ${istTime} IST (${utcIso})`);

  const openTasks = tasks ?? [];
  if (openTasks.length > 0) {
    const taskStr = openTasks
      .map((t) => `[ID: ${t.id}] "${t.title}"${t.due_date ? ` (due ${t.due_date})` : ""}`)
      .join("\n  ");
    lines.push(`- Open task(s):\n  ${taskStr}`);
  } else {
    lines.push("- No open tasks");
  }

  const docs = studyResources ?? [];
  if (docs.length > 0) {
    const docStr = docs
      .map((d) => `[ID: ${d.id}] "${d.title}" (${d.kind}) - ${d.status}`)
      .join("\n  ");
    lines.push(`- Documents / Study Resources available in workspace:\n  ${docStr}`);
  } else {
    lines.push("- No documents available in workspace");
  }

  // Calculate Roadmap Study Streak
  const activeStudyDates = new Set<string>();
  (roadmapItems ?? []).forEach((item) => {
    if (item.done) {
      if (item.updated_at) activeStudyDates.add(item.updated_at.slice(0, 10));
      else if (item.created_at) activeStudyDates.add(item.created_at.slice(0, 10));
    }
  });
  (focusSessions ?? []).forEach((fs) => {
    const mins = fs.counted_minutes ?? fs.minutes ?? 0;
    if (mins > 0 && fs.created_at) activeStudyDates.add(fs.created_at.slice(0, 10));
  });

  const todayStudied = activeStudyDates.has(todayStr);
  let roadmapStreak = 0;
  const startOffset = todayStudied ? 0 : activeStudyDates.has(fmtDate(new Date(Date.now() - 86400000))) ? 1 : null;
  if (startOffset !== null) {
    for (let i = startOffset; i < 365; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      if (activeStudyDates.has(fmtDate(d))) roadmapStreak++;
      else break;
    }
  }

  lines.push(`- Roadmap Study Streak: ${roadmapStreak} day(s)${todayStudied ? " (active today)" : " (not yet studied today)"}`);

  const goalsList = goals ?? [];
  if (goalsList.length > 0) {
    const goalStrs = goalsList.map((g) => {
      const gMs = (milestonesData ?? []).filter((m) => m.goal_id === g.id);
      const msStr =
        gMs.length > 0
          ? `\n    Milestones: ${gMs.map((m) => `[ID: ${m.id}] "${m.title}" (${m.done ? "done" : "pending"})`).join(", ")}`
          : "";
      return `[ID: ${g.id}] "${g.title}" (${g.progress}% progress${g.target_date ? `, target: ${g.target_date}` : ""})${msStr}`;
    });
    lines.push(`- Goals:\n  ${goalStrs.join("\n  ")}`);
  } else {
    lines.push("- No goals set up");
  }

  const roadmapsList = roadmaps ?? [];
  if (roadmapsList.length > 0) {
    lines.push(
      `- Roadmaps:\n  ${roadmapsList.map((r) => `[ID: ${r.id}] ${r.topic}`).join("\n  ")}`,
    );
  }

  const moodStr = (moods ?? []).map((m) => m.mood ?? "—").join(" ");
  if (moodStr.trim()) {
    lines.push(`- Mood this week: ${moodStr}`);
  }

  const focusMin = (focusSessions ?? []).reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  lines.push(`- Focus: ${focusMin} min this week`);

  return lines.join("\n");
}

import {
  getCachedUserContext,
  setCachedUserContext,
  invalidateUserContextCache,
} from "@/lib/user-context-cache.server";
export { invalidateUserContextCache };

async function getOrBuildUserContext(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
): Promise<string> {
  const cached = getCachedUserContext(userId);
  if (cached) {
    return cached;
  }
  const text = await buildUserContext(supabase, userId);
  setCachedUserContext(userId, text, 20_000);
  return text;
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json()) as ChatBody;
        const messages = body.messages;
        const threadId = typeof body.threadId === "string" ? body.threadId : null;
        if (!Array.isArray(messages) || !threadId) {
          return new Response("messages and threadId are required", {
            status: 400,
          });
        }

        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return new Response("Unauthorized", { status: 401 });

        const supabase = createClient<Database>(
          process.env["SUPABASE_URL"]!,
          process.env["SUPABASE_PUBLISHABLE_KEY"]!,
          {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: `Bearer ${token}` } },
          },
        );
        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData.user) return new Response("Unauthorized", { status: 401 });
        const userId = userData.user.id;
        const traceId = nanoid();
        const uiMessages = messages as UIMessage[];
        log(
          "info",
          "chat_request",
          { threadId, messageCount: uiMessages.length },
          { userId, traceId },
        );

        const key = getAiApiKey();
        if (!key)
          return new Response(
            "Missing AI API Key (please set GROQ_API_KEY, MISTRAL_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY)",
            { status: 500 },
          );

        const isDeepResearch = Boolean(body.deepResearch);
        const topicItemId = typeof body.topicItemId === "string" ? body.topicItemId : null;
        const activePageId = typeof body.activePageId === "string" ? body.activePageId : null;
        const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
        const rawUploaded = Array.isArray(body.uploadedDocuments) ? body.uploadedDocuments : [];

        const lastUserMsg = uiMessages.filter((m) => m.role === "user").at(-1);
        const lastUserText =
          lastUserMsg?.parts
            ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
            .map((p) => p.text)
            .join(" ")
            .trim() ?? "";

        const localIntent = analyzePromptIntent(lastUserText, {
          hasTopicItem: Boolean(topicItemId),
          hasActivePage: Boolean(activePageId),
          hasAttachments: rawUploaded.length > 0 || rawAttachments.length > 0,
          isDeepResearch,
        });

        const isSimpleGreeting = localIntent.isGreeting;
        const isObviousWorkspaceAction = localIntent.scope === "workspace_action";

        const recentTurnsForRouting =
          !isDeepResearch &&
          !isSimpleGreeting &&
          localIntent.scope !== "off_topic" &&
          lastUserText.trim().length > 3
            ? uiMessages
                .slice(-4)
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                .map((m: any) => {
                  const txt =
                    m.parts
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      ?.filter((p: any) => p.type === "text")
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      .map((p: any) => p.text)
                      .join(" ") ?? "";
                  return `${m.role}: ${txt.slice(0, 300)}`;
                })
                .join("\n")
            : null;

        // Start independent DB lookups and routing in parallel with rate/usage checks
        const userContextPromise = getOrBuildUserContext(supabase, userId);
        const topicItemPromise = topicItemId
          ? supabase
              .from("roadmap_items")
              .select("title, detail, phase, content, roadmap_id, parent_id")
              .eq("id", topicItemId)
              .maybeSingle()
          : Promise.resolve({ data: null });
        const activePagePromise = activePageId
          ? supabase.from("pages").select("id, title").eq("id", activePageId).maybeSingle()
          : Promise.resolve({ data: null });
        const threadLookupPromise = supabase
          .from("chat_threads")
          .select("id")
          .eq("id", threadId)
          .eq("user_id", userId)
          .maybeSingle();
        const routingPromise =
          recentTurnsForRouting !== null
            ? Promise.race([
                classifyQueryRouting({
                  query: lastUserText,
                  apiKey: key,
                  conversationContext: recentTurnsForRouting,
                  traceId,
                }).catch((routeErr) => {
                  log("warn", "query_routing_classification_failed", { error: String(routeErr) }, { userId, traceId });
                  return null;
                }),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
              ])
            : Promise.resolve(null);

        let limits: Awaited<ReturnType<typeof getRemainingLimitsServer>>;
        let threadLookup: Awaited<typeof threadLookupPromise>;
        try {
          const [, , fetchedLimits, fetchedThread] = await Promise.all([
            checkPlanUsage(supabase, userId, "api_chat"),
            checkRateLimit(supabase, userId, "api_chat", 50, 60),
            getRemainingLimitsServer(supabase, userId),
            threadLookupPromise,
          ]);
          limits = fetchedLimits;
          threadLookup = fetchedThread;
        } catch (error) {
          return handleRateLimitError(error, 60);
        }

        let activeThreadId = threadId;
        if (!threadLookup.data) {
          // The client may hold a thread id that no longer exists (cleared data,
          // new device, or foreign key). Recreate it or fallback smoothly.
          const { data: created, error: threadError } = await supabase
            .from("chat_threads")
            .upsert(
              { id: activeThreadId, user_id: userId, title: "New conversation" },
              { onConflict: "id" },
            )
            .select("id")
            .maybeSingle();

          if (threadError || !created) {
            log(
              "warn",
              "thread_upsert_fallback",
              { error: threadError?.message, threadId: activeThreadId },
              { userId, traceId },
            );
            const { data: fallbackThread } = await supabase
              .from("chat_threads")
              .insert({ user_id: userId, title: "New conversation" })
              .select("id")
              .single();
            if (fallbackThread) {
              activeThreadId = fallbackThread.id;
            } else {
              return new Response("Unable to establish chat session", { status: 500 });
            }
          }
        }

        const last = uiMessages[uiMessages.length - 1];
        if (last && last.role === "user") {
          // Non-blocking fire-and-forget user message persistence
          void supabase
            .from("chat_messages")
            .insert({
              thread_id: activeThreadId,
              user_id: userId,
              role: "user",
              message: last as never,
              client_id: last.id,
            })
            .then(({ error }) => {
              if (error)
                log(
                  "warn",
                  "persist_user_message_failed",
                  { error: error.message },
                  { userId, traceId },
                );
            });
        }

        // --- 1. Persist chat attachments as study_resources BEFORE building user context ---
        const attachedTextMap: Record<string, string> = {};
        const attachedDocBlocks: string[] = [];
        for (const att of rawAttachments) {
          try {
            if (typeof att.dataUrl !== "string" || typeof att.filename !== "string") continue;

            // Decode base64 data URL → Buffer
            let base64Data = "";
            let dataUrlMime = "application/octet-stream";
            if (att.dataUrl.startsWith("data:")) {
              const commaIdx = att.dataUrl.indexOf(",");
              if (commaIdx !== -1) {
                base64Data = att.dataUrl.slice(commaIdx + 1);
                const meta = att.dataUrl.slice(5, commaIdx);
                if (meta && !meta.includes("base64")) {
                  dataUrlMime = meta.split(";")[0] || dataUrlMime;
                } else if (meta && meta.includes(";") && !meta.startsWith(";")) {
                  dataUrlMime = meta.split(";")[0] || dataUrlMime;
                }
              }
            }
            if (!base64Data) continue;

            // Early size check from base64 length estimate (avoids full buffer allocation for oversized files)
            const estimatedBytes = Math.ceil(base64Data.length * 0.75);
            const MAX_FILE_SIZE_EARLY = limits.maxFileSizeMb * 1024 * 1024;
            if (estimatedBytes > MAX_FILE_SIZE_EARLY) {
              log(
                "warn",
                "attachment_blocked_size_early",
                {
                  filename: att.filename,
                  estimatedMb: (estimatedBytes / (1024 * 1024)).toFixed(1),
                },
                { userId, traceId },
              );
              continue;
            }

            const buffer = Buffer.from(base64Data, "base64");
            const rawMime =
              typeof att.mimeType === "string" &&
              att.mimeType &&
              att.mimeType !== "application/octet-stream"
                ? att.mimeType
                : dataUrlMime;

            const lowerFilename = att.filename.toLowerCase();

            // Normalize MIME type by filename extension fallback
            let mime = rawMime;
            if (lowerFilename.endsWith(".pdf") && mime !== "application/pdf") {
              mime = "application/pdf";
            } else if (
              (lowerFilename.endsWith(".png") ||
                lowerFilename.endsWith(".jpg") ||
                lowerFilename.endsWith(".jpeg") ||
                lowerFilename.endsWith(".webp") ||
                lowerFilename.endsWith(".gif")) &&
              !mime.startsWith("image/")
            ) {
              mime = lowerFilename.endsWith(".png")
                ? "image/png"
                : lowerFilename.endsWith(".webp")
                  ? "image/webp"
                  : lowerFilename.endsWith(".gif")
                    ? "image/gif"
                    : "image/jpeg";
            } else if (
              (lowerFilename.endsWith(".txt") ||
                lowerFilename.endsWith(".md") ||
                lowerFilename.endsWith(".csv") ||
                lowerFilename.endsWith(".json")) &&
              !mime.startsWith("text/")
            ) {
              mime = lowerFilename.endsWith(".json")
                ? "application/json"
                : lowerFilename.endsWith(".csv")
                  ? "text/csv"
                  : lowerFilename.endsWith(".md")
                    ? "text/markdown"
                    : "text/plain";
            }

            // Determine kind from mime type / filename
            let kind: string;
            if (mime.startsWith("image/")) kind = "image";
            else if (mime === "application/pdf" || lowerFilename.endsWith(".pdf")) kind = "pdf";
            else kind = "note";

            const allowedMimeTypes = [
              "image/jpeg",
              "image/png",
              "image/webp",
              "image/gif",
              "application/pdf",
              "text/plain",
              "text/markdown",
              "text/csv",
              "application/json",
              "application/octet-stream",
              "application/x-pdf",
            ];

            if (!allowedMimeTypes.includes(mime) && !lowerFilename.endsWith(".pdf")) {
              log(
                "warn",
                "attachment_blocked_mime",
                { mime, filename: att.filename },
                { userId, traceId },
              );
              continue;
            }

            const MAX_FILE_SIZE = limits.maxFileSizeMb * 1024 * 1024;
            if (buffer.length > MAX_FILE_SIZE) {
              log(
                "warn",
                "attachment_blocked_size",
                { filename: att.filename },
                { userId, traceId },
              );
              continue;
            }

            const safeName = att.filename.replace(/[^a-zA-Z0-9.-]/g, "_").replace(/\.+/g, ".");
            const storagePath = `${userId}/${Date.now()}-${safeName}`;

            // Use the request-scoped client for the normal upload path. It carries the
            // signed-in user's JWT, so it works with the Storage/RLS policies even when
            // a Vercel deployment does not have the service-role secret configured.
            let { error: uploadErr } = await supabase.storage
              .from("materials")
              .upload(storagePath, buffer, {
                contentType: mime,
                upsert: true,
              });

            if (
              uploadErr &&
              (uploadErr.message.includes("not found") ||
                uploadErr.message.includes("does not exist") ||
                uploadErr.message.includes("Bucket"))
            ) {
              // This is only a compatibility fallback for projects created before the
              // materials-bucket migration. New deployments provision it in Supabase.
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              await supabaseAdmin.storage.createBucket("materials", { public: false });
              const retry = await supabase.storage.from("materials").upload(storagePath, buffer, {
                contentType: mime,
                upsert: true,
              });
              uploadErr = retry.error;
            }

            if (uploadErr) {
              log(
                "error",
                "attachment_upload_failed",
                { filename: att.filename, error: uploadErr.message },
                { userId, traceId },
              );
              continue;
            }

            // Server-side text extraction for PDFs and text documents
            let extractedText: string | null = null;
            if (kind === "pdf" || lowerFilename.endsWith(".pdf")) {
              const { extractPdfTextServer } = await import("@/lib/pdf-parser.server");
              extractedText = await extractPdfTextServer(buffer);
            } else if (kind === "note" || mime.startsWith("text/")) {
              extractedText = buffer.toString("utf-8");
            }

            // If extraction produced nothing, tell the model explicitly — don't inject raw bytes
            if ((!extractedText || extractedText.trim().length === 0) && buffer.length > 0) {
              extractedText =
                `(Remi: The text content of "${att.filename}" could not be extracted. ` +
                `It may be a scanned image, a secured/encrypted PDF, or a format that doesn't contain a text layer. ` +
                `Please inform the user clearly that you cannot read this specific file's content, ` +
                `and suggest they paste the text directly if they need you to analyze it.)`;
            }

            // Insert study_resources row
            const title = att.filename.replace(/\.[^.]+$/, "");
            const { data: insertedResource, error: insertErr } = await supabase
              .from("study_resources")
              .insert({
                user_id: userId,
                title,
                kind,
                storage_path: storagePath,
                mime_type: mime,
                roadmap_id: null,
                extracted_text: extractedText,
                status: "ready",
              })
              .select("id")
              .single();

            if (insertErr) {
              log(
                "error",
                "attachment_resource_save_failed",
                { filename: att.filename, error: insertErr.message },
                { userId, traceId },
              );
            } else if (insertedResource && extractedText && extractedText.length > 0) {
              // Trigger background chunking and embedding
              saveDocumentTextAndEmbed(
                supabase,
                insertedResource.id,
                extractedText,
                undefined,
                userId,
              ).catch((e) => {
                log(
                  "error",
                  "document_processor_trigger_failed",
                  { error: String(e) },
                  { userId, traceId },
                );
              });
            }

            if (extractedText && extractedText.trim().length > 0) {
              attachedTextMap[att.filename] = extractedText;
              // For PDFs, inject only a short summary header — Remi should use readDocument
              // for specific queries. Injecting 50k chars burns context window on every turn.
              if (kind === "pdf" || lowerFilename.endsWith(".pdf")) {
                attachedDocBlocks.push(
                  `\n\n## Attached PDF: "${att.filename}"` +
                  `\n(Document has been saved to workspace and is being processed for semantic search.)` +
                  `\nDocument opening preview (first 3000 chars):\n${extractedText.slice(0, 3000)}`,
                );
              } else {
                // Plain text/markdown: safe to inline fully up to 8000 chars
                attachedDocBlocks.push(
                  `\n\n## Attached File Content: "${att.filename}"\n${extractedText.slice(0, 8000)}`,
                );
              }
            }
          } catch (attErr) {
            log(
              "error",
              "attachment_persist_error",
              { error: String(attErr) },
              { userId, traceId },
            );
          }
        }

        // --- 2. Handle uploadedDocuments references (pre-uploaded directly to Supabase Storage) ---
        for (const ref of rawUploaded) {
          if (typeof ref.resourceId !== "string" || typeof ref.filename !== "string") continue;

          // Fetch document status and preview from database
          const { data: docRecord } = await supabase
            .from("study_resources")
            .select("id, title, extracted_text, summary, page_count")
            .eq("id", ref.resourceId)
            .maybeSingle();

          const extractedText = docRecord?.extracted_text;
          if (extractedText && extractedText.trim().length > 0) {
            attachedTextMap[ref.filename] = extractedText;
            attachedDocBlocks.push(
              `\n\n## Uploaded Document: "${ref.filename}" (Document ID: ${ref.resourceId}, ${docRecord.page_count ?? "N/A"} pages)` +
              `\nDocument content preview (first 10,000 characters):\n${extractedText.slice(0, 10000)}` +
              `\n\nUse \`readDocument("${ref.resourceId}", query)\` for specific chapters or in-depth semantic search.`,
            );
          } else {
            attachedDocBlocks.push(
              `\n\n## Uploaded Document Attached by User: "${ref.filename}" (Document ID: ${ref.resourceId})` +
              `\nThe user attached this file to their message.` +
              `\nACTION REQUIRED: You MUST immediately call the \`readDocument\` tool with document_id: "${ref.resourceId}" and query: "${lastUserText || "summarize document"}" to read its content and answer the user. NEVER refuse or ask the user to paste text.`,
            );
          }
        }

        const [userContext, topicItemRes, activePageRes, routingResult] = await Promise.all([
          userContextPromise,
          topicItemPromise,
          activePagePromise,
          routingPromise,
        ]);

        // When the learner asks a doubt from a lesson page, give Remi that lesson.
        let topicBlock = "";
        const item = topicItemRes.data;
        if (item) {
          const [{ data: roadmap }, { data: parent }] = await Promise.all([
            supabase.from("roadmaps").select("topic").eq("id", item.roadmap_id).maybeSingle(),
            item.parent_id
              ? supabase
                  .from("roadmap_items")
                  .select("title")
                  .eq("id", item.parent_id)
                  .maybeSingle()
              : Promise.resolve({ data: null as { title: string } | null }),
          ]);
          topicBlock = `\n\n## The topic they are reading right now
Subject: ${roadmap?.topic ?? "—"}
Topic: ${parent?.title ?? item.phase}
Sub-topic: ${item.title}${item.detail ? `\nIntent: ${item.detail}` : ""}

Lesson text they can see (answer their doubts against this, and go deeper when asked; web-search if the lesson doesn't cover it):
${(item.content ?? "No lesson written yet.").slice(0, 6000)}`;
        }

        let activePageBlock = "";
        const curPage = activePageRes.data;
        if (curPage) {
          activePageBlock = `\n\n## Notebook Page Currently Open on User's Screen:
Page ID: ${curPage.id}
Title: "${curPage.title}"
(If asked to edit or add images to the notebook page, call editNotebook with page_id: "${curPage.id}")`;
        }

        const attachedBlock = attachedDocBlocks.length > 0 ? attachedDocBlocks.join("") : "";
        const systemPrompt = `${SYSTEM_PROMPT}\n\n${userContext}${topicBlock}${activePageBlock}${attachedBlock}`;

        // --- Sanitize UI messages to prevent raw PDF dataUrl payloads from crashing AI Gateway ---
        // Find the latest message index for each file attachment so we only inline full text once
        const lastFileMsgIdxMap: Record<string, number> = {};
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        uiMessages.forEach((m: any, mIdx: number) => {
          if (Array.isArray(m.parts)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            m.parts.forEach((p: any) => {
              if (p.type === "file") {
                const fn = p.filename ?? p.name ?? "attached document";
                lastFileMsgIdxMap[fn] = mIdx;
              }
            });
          }
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sanitizedUiMessages = uiMessages.map((m: any, mIdx: number) => {
          if (!Array.isArray(m.parts)) return m;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const cleanParts = m.parts.map((p: any) => {
            if (p.type === "text") return p;
            if (p.type === "image" || (p.type === "file" && p.mediaType?.startsWith("image/"))) {
              return p;
            }
            if (p.type === "file") {
              const filename = p.filename ?? p.name ?? "attached document";
              const isLatestReference = lastFileMsgIdxMap[filename] === mIdx;
              const textContent = attachedTextMap[filename];
              if (textContent) {
                if (isLatestReference) {
                  return {
                    type: "text",
                    text: `[Attached Document: "${filename}"]\n--- BEGIN DOCUMENT CONTENT ("${filename}") ---\n${textContent.slice(0, 40000)}\n--- END DOCUMENT CONTENT ---`,
                  };
                } else {
                  return {
                    type: "text",
                    text: `[Attached Document: "${filename}" — content previously analyzed in earlier turn]`,
                  };
                }
              }
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const uploadedDoc = rawUploaded.find((u: any) => u.filename === filename);
              if (uploadedDoc) {
                return {
                  type: "text",
                  text: `[Attached Document: "${filename}" (document_id: "${uploadedDoc.resourceId}") — Call readDocument("${uploadedDoc.resourceId}", query) to read its contents]`,
                };
              }
              return {
                type: "text",
                text: `[Attached file: "${filename}"]`,
              };
            }
            return p;
          });
          return { ...m, parts: cleanParts };
        });

        let assistantPersisted = false;
        const persistAssistant = async (msg: unknown, clientId?: string) => {
          if (assistantPersisted) return;
          assistantPersisted = true;

          const normalized = normalizeUIMessage(msg) ?? {
            id: clientId ?? nanoid(),
            role: "assistant",
            parts: [{ type: "text", text: typeof msg === "string" ? msg : "" }],
          };

          const { error } = await supabase.from("chat_messages").insert({
            thread_id: activeThreadId,
            user_id: userId,
            role: "assistant",
            message: normalized as never,
            client_id: normalized.id ?? clientId ?? null,
          });
          if (error)
            log(
              "warn",
              "persist_assistant_message_failed",
              { error: error.message, threadId: activeThreadId },
              { userId, traceId },
            );
          await supabase
            .from("chat_threads")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", activeThreadId);
        };

        const isComplexResearchQuery = isDeepResearch;

        const chatModelName = isComplexResearchQuery ? getResearchModelName() : getAiModelName();

        let routingDirective = "";
        let routingSearchRequired: boolean | null = null;
        if (routingResult) {
          routingSearchRequired = routingResult.search_required;
          if (routingResult.search_required && routingResult.confidence !== "low") {
            routingDirective = `\n\nROUTING DIRECTIVE: Search analysis indicates external grounding is needed (${routingResult.reasoning}). You SHOULD call webSearch, searchArxiv, or searchPapers before finalizing claims.`;
          } else if (!routingResult.search_required && routingResult.confidence === "high") {
            routingDirective = `\n\nROUTING DIRECTIVE: Query is grounded in workspace data or established principles (${routingResult.reasoning}). Avoid unnecessary web searches.`;
          }
        }

        // Guardrail refusal if classified off-topic deterministically or with high confidence
        const isOffTopicBlocked =
          !isDeepResearch &&
          !topicItemId &&
          !activePageId &&
          rawUploaded.length === 0 &&
          rawAttachments.length === 0 &&
          (localIntent.scope === "off_topic" ||
            (routingResult?.domain_scope === "off_topic" && routingResult.confidence === "high"));

        if (isOffTopicBlocked) {
          const textPartId = generateId();
          const refusalStream = createUIMessageStream({
            execute: async ({ writer }) => {
              writer.write({ type: "text-start", id: textPartId });
              writer.write({ type: "text-delta", id: textPartId, delta: OFF_TOPIC_REFUSAL_MESSAGE });
              writer.write({ type: "text-end", id: textPartId });
              await persistAssistant(OFF_TOPIC_REFUSAL_MESSAGE);
            },
          });
          const refusalRes = createUIMessageStreamResponse({ stream: refusalStream });
          refusalRes.headers.set("X-Trace-Id", traceId);
          return refusalRes;
        }

        // Determine prompt media intent (none | images | videos | both)
        const wantImages =
          localIntent.mediaIntent === "images" ||
          localIntent.mediaIntent === "both" ||
          routingResult?.media_intent === "images" ||
          routingResult?.media_intent === "both";
        const wantVideos =
          localIntent.mediaIntent === "videos" ||
          localIntent.mediaIntent === "both" ||
          routingResult?.media_intent === "videos" ||
          routingResult?.media_intent === "both";

        // Select only relevant tool groups for this turn so small/chat requests stay well under provider TPM caps (e.g. Groq 8,000 TPM)
        const recentContextText = uiMessages
          .slice(-2)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((m: any) =>
            Array.isArray(m.parts)
              ? m.parts
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  .filter((p: any) => p.type === "text")
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  .map((p: any) => p.text)
                  .join(" ")
              : "",
          )
          .join(" ");

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const selectedTools: Record<string, any> = {};
        if (isDeepResearch) {
          const allResearch = getResearchTools(supabase, userId, traceId, threadId, key, true);
          if ("deepResearch" in allResearch) {
            selectedTools["deepResearch"] = allResearch["deepResearch"];
          }
        } else if (!isSimpleGreeting) {
          const needsTasks = /\b(task|tasks|todo|to-do|goal|goals|milestone|milestones|deadline|due|remind|schedule|progress|complete|finish|mark|done)\b/i.test(recentContextText);
          const needsRoadmap =
            Boolean(topicItemId) ||
            /\b(roadmap|curriculum|learn|study|syllabus|lesson|course|phase|topic|subtopic|plan|teach)\b/i.test(recentContextText);
          const needsNotebook =
            Boolean(activePageId) ||
            /\b(notebook|page|notes|write|edit|draft|canvas|summary\s+page)\b/i.test(recentContextText);
          const needsDocuments =
            rawUploaded.length > 0 ||
            attachedDocBlocks.length > 0 ||
            /\b(pdf|doc|document|file|upload|uploaded|read|paper|notes|resource|material|transcript|summarize)\b/i.test(recentContextText);

          const priorUserTexts = uiMessages
            .filter((m) => m.role === "user")
            .slice(0, -1)
            .map((m) =>
              m.parts
                ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
                .map((p) => p.text)
                .join(" ")
                .trim() ?? "",
            )
            .filter(Boolean);

          const roadmapReadiness = assessRoadmapPromptReadiness(lastUserText, priorUserTexts);
          const isEditingOrReadingExistingRoadmap =
            /\b(update|modify|change|edit|expand|add\s+phase|add\s+topic|read|show\s+my|write\s+lesson)\b/i.test(
              lastUserText,
            );
          const holdNewRoadmapGeneration =
            roadmapReadiness.isRoadmapRequest &&
            !isEditingOrReadingExistingRoadmap &&
            (!roadmapReadiness.hasConcreteTopic ||
              (!roadmapReadiness.hasDiagnosticContext && !roadmapReadiness.wantsInstantGeneration));

          if (needsTasks) Object.assign(selectedTools, getTasksAndGoalsTools(supabase, userId, traceId, threadId));
          if (needsRoadmap) {
            const rTools = getRoadmapTools(supabase, userId, traceId, threadId, key);
            if (holdNewRoadmapGeneration) {
              // Keep read/update/lesson tools available, but withhold createRoadmap/delegateToPlanner until diagnostic info is collected
              selectedTools["readRoadmap"] = rTools["readRoadmap"];
              selectedTools["updateRoadmap"] = rTools["updateRoadmap"];
              selectedTools["writeLessonForSubtopic"] = rTools["writeLessonForSubtopic"];
              routingDirective += !roadmapReadiness.hasConcreteTopic
                ? `\n\nROADMAP DIRECTIVE: The user wants a roadmap but has NOT named a specific topic yet. Do NOT invent a topic or create any roadmap. Warmly ask 3 crisp questions: (1) What specific topic or skill do you want to learn? (2) What is your current experience level (beginner, intermediate, or advanced)? (3) What is your main goal or weekly study time?`
                : `\n\nROADMAP DIRECTIVE: Ask 2-3 brief diagnostic questions (current experience level: beginner/intermediate/advanced, target goal or project, and weekly study time) before building their roadmap so it is genuinely personalized. (Mention they can say "just build it" if they prefer defaults.)`;
            } else {
              Object.assign(selectedTools, rTools);
            }
          }
          if (needsNotebook) Object.assign(selectedTools, getNotebookTools(supabase, userId, traceId, key, activePageId));
          if (needsDocuments) Object.assign(selectedTools, getDocumentTools(supabase, userId, traceId, threadId));

          const researchTools = getResearchTools(supabase, userId, traceId, threadId, key, false);
          if (
            routingSearchRequired === true ||
            /\b(search|web|latest|news|current|today|202\d|link|url|source|verify|check|find|look\s+up|compare|recommend)\b/i.test(recentContextText)
          ) {
            selectedTools["webSearch"] = researchTools["webSearch"];
          }
          if (
            routingSearchRequired === true ||
            /\b(paper|papers|arxiv|journal|study|studies|citation|literature|preprint|author|doi|research)\b/i.test(recentContextText)
          ) {
            selectedTools["searchArxiv"] = researchTools["searchArxiv"];
            selectedTools["searchPapers"] = researchTools["searchPapers"];
          }
          if (/\b(docs|documentation|api|sdk|library|framework|react|python|typescript|next|tailwind|supabase)\b/i.test(recentContextText)) {
            selectedTools["searchDocs"] = researchTools["searchDocs"];
          }
          if (wantImages) {
            selectedTools["searchPhotos"] = researchTools["searchPhotos"];
          }
          if (wantVideos) {
            selectedTools["searchVideos"] = researchTools["searchVideos"];
            selectedTools["researchResources"] = researchTools["researchResources"];
          }
          if (/\b(weather|temperature|forecast|rain|climate)\b/i.test(recentContextText)) {
            selectedTools["getWeather"] = researchTools["getWeather"];
          }

          const systemTools = getSystemTools(supabase, userId, traceId, threadId);
          if (/\b(prefer|preference|style|format|always|never|remember|i\s+am|i'm|my\s+name|my\s+goal|background|learn\s+best|concise|detailed)\b/i.test(recentContextText)) {
            selectedTools["saveMemory"] = systemTools["saveMemory"];
          }
          if (/\b(forget|update\s+memory|change\s+preference|stop\s+remembering|memory|memories)\b/i.test(recentContextText)) {
            selectedTools["updateMemory"] = systemTools["updateMemory"];
            selectedTools["forgetMemory"] = systemTools["forgetMemory"];
          }
          if (/\b(time|timezone|clock|ist|utc|est|pst)\b/i.test(recentContextText)) {
            selectedTools["getCurrentTime"] = systemTools["getCurrentTime"];
          }
        }

        let mediaDirective = "";
        if (!isDeepResearch && !isSimpleGreeting) {
          if (wantImages && wantVideos) {
            mediaDirective = `\n\nMEDIA DIRECTIVE: Prompt intent benefits from BOTH visual diagrams and videos. Call \`searchPhotos\` (embed 1-2 clean \`![caption](url)\` diagrams) AND \`searchVideos\` (include 1-2 verified YouTube links in '### Recommended Videos').`;
          } else if (wantImages) {
            mediaDirective = `\n\nMEDIA DIRECTIVE: Prompt intent benefits from a visual diagram/illustration. Call \`searchPhotos\` and include 1 clean \`![caption](url)\` image inline.`;
          } else if (wantVideos) {
            mediaDirective = `\n\nMEDIA DIRECTIVE: Prompt intent benefits from video tutorials/walkthroughs. Call \`searchVideos\` and include 1-2 verified YouTube links in a '### Recommended Videos' section.`;
          } else {
            mediaDirective = `\n\nMEDIA DIRECTIVE: Prompt intent is best served cleanly with text/formulas/code only. Do NOT insert unrequested images or video links.`;
          }
        }

        let finalSystemPrompt = `${systemPrompt}${routingDirective}${mediaDirective}`;
        if (body.deepResearch) {
          finalSystemPrompt += `\n\nCRITICAL DIRECTIVE: The user has EXPLICITLY activated Deep Research Mode. You MUST immediately call the \`deepResearch\` tool. After the tool returns its result, output ONLY a single short sentence: "Deep research complete — see the report card below." Do NOT repeat or re-summarize the report text.`;
        }

        const gateway = createAiGatewayProvider(key);
        // For deep research, stop after step 1 (1 tool call only).
        // A 2nd step would send the entire ~10k-token report back to the LLM as context,
        // which frequently fails with context-length / rate-limit errors and causes
        // the "Completed with warnings" dropout. The UI reads the report directly from
        // the tool output, so no follow-up text generation is needed.
        const stopCondition = body.deepResearch ? stepCountIs(1) : stepCountIs(50);

        // Sliding context window for model generation to prevent unbounded token/latency growth
        const isGroqActive = Boolean(process.env["GROQ_API_KEY"]) || key.startsWith("gsk_");
        const MAX_HISTORY_MESSAGES = isGroqActive ? 10 : 20;
        let messagesForModel = sanitizedUiMessages;
        if (sanitizedUiMessages.length > MAX_HISTORY_MESSAGES) {
          const firstMsg = sanitizedUiMessages[0];
          const recentMsgs = sanitizedUiMessages.slice(-(MAX_HISTORY_MESSAGES - 1));
          messagesForModel = [firstMsg, ...recentMsgs];
        }
        if (isGroqActive && messagesForModel.length > 1) {
          // Keep prior turns concise under Groq's 8,000 TPM free-tier cap
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          messagesForModel = messagesForModel.map((m: any, idx: number) => {
            if (idx === messagesForModel.length - 1 || !Array.isArray(m.parts)) return m;
            return {
              ...m,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              parts: m.parts.map((p: any) =>
                p.type === "text" && typeof p.text === "string" && p.text.length > 1200
                  ? { ...p, text: `${p.text.slice(0, 1200)}\n...[truncated]` }
                  : p,
              ),
            };
          });
        }
        const modelMessages = await convertToModelMessages(messagesForModel);

        const chatProviderOptions = getAiProviderOptions(
          chatModelName,
          isDeepResearch ? "research" : "standard",
        );

        // createUIMessageStream keeps the HTTP response alive via writer.merge().
        // Without this wrapper, the connection goes idle while deepResearch tool
        // (60-90s) is executing and the server drops it, causing "Completed with warnings".
        const uiStream = createUIMessageStream({
          execute: async ({ writer }) => {
            const result = streamText({
              model: gateway(chatModelName),
              system: finalSystemPrompt,
              messages: modelMessages,
              ...(Object.keys(selectedTools).length > 0 ? { tools: selectedTools } : {}),
              ...(chatProviderOptions ? { providerOptions: chatProviderOptions } : {}),
              maxRetries: 2,
              stopWhen: stopCondition,
              onError: ({ error }) => {
                log("error", "stream_text_error", { error: String(error) }, { userId, traceId });
              },
            });

            writer.merge(
              result.toUIMessageStream({
                originalMessages: uiMessages,
                onFinish: async ({ responseMessage }) => {
                  if (responseMessage) {
                    await persistAssistant(responseMessage, responseMessage.id);
                  }
                },
                onError: (error) => {
                  log("error", "to_ui_stream_error", { error: String(error) }, { userId, traceId });
                  return error instanceof Error ? error.message : "Stream connection interrupted.";
                },
              }),
            );
          },
          onError: (error) => {
            log("error", "chat_stream_error", { error: String(error) }, { userId, traceId });
            return error instanceof Error ? error.message : "An error occurred. Please retry.";
          },
        });

        const streamResponse = createUIMessageStreamResponse({ stream: uiStream });

        streamResponse.headers.set("X-Accel-Buffering", "no");
        streamResponse.headers.set("Cache-Control", "no-cache");
        streamResponse.headers.set("Connection", "keep-alive");
        streamResponse.headers.set("X-Trace-Id", traceId);

        return streamResponse;
      },
    },
  },
});
