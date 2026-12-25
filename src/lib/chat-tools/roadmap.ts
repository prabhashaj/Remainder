import { z } from "zod";
import { tool } from "ai";
import { wrapTool } from "./wrap-tool";
import type { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

import { isGenericPlaceholderTopic } from "@/lib/agent-guardrails";
import { runPlanner, runPlannerAgent, createPlannerTools } from "@/lib/agents/planner.server";
import { writeLesson } from "@/lib/agents/curriculum.server";

export function getRoadmapTools(
  supabase: ReturnType<typeof createClient<Database>>,
  userId: string,
  traceId: string,
  threadId: string | null,
  key: string,
) {
  const plannerTools = createPlannerTools(supabase as any, userId);

  return {
    createRoadmap: tool({
      description:
        "Construct a personalized learning roadmap ONLY AFTER you know the user's concrete topic AND either their experience level/goal or they explicitly asked to generate immediately. NEVER call this tool with generic placeholder topics like 'General Study' or when the topic has not been named by the user.",
      inputSchema: z.object({
        topic: z.string().describe("The core topic, skill, subject, or technology to learn"),
        experience_level: z
          .string()
          .nullable()
          .optional()
          .describe(
            "The user's starting background, familiarity, or experience level (e.g. beginner, intermediate, advanced)",
          ),
        end_goal: z
          .string()
          .nullable()
          .optional()
          .describe(
            "The user's target outcome, project, career ambition, or milestone they want to achieve",
          ),
        time_commitment: z
          .string()
          .nullable()
          .optional()
          .describe(
            "The user's weekly availability, time commitment, or learning pace",
          ),
        additional_context: z
          .string()
          .nullable()
          .optional()
          .describe(
            "Any additional preferences, specific tools, or sub-disciplines requested",
          ),
      }),
      execute: async (input) =>
        wrapTool(
          "createRoadmap",
          async () => {
            if (isGenericPlaceholderTopic(input.topic)) {
              return {
                success: false,
                needsClarification: true,
                error:
                  "Missing concrete topic. Do NOT invent a placeholder topic—ask the user what exact skill or subject they want to learn, their experience level (beginner/intermediate/advanced), and their goal.",
              };
            }
            return runPlannerAgent({
              ...input,
              apiKey: key,
              supabase: supabase as any,
              userId,
              traceId,
            });
          },
          supabase,
          userId,
          traceId,
          threadId,
          input,
        ),
    }),
    updateRoadmap: plannerTools.updateRoadmap,

    delegateToPlanner: tool({
      description:
        "Delegate complex workspace planning tasks to the planner agent.",
      inputSchema: z.object({
        instruction: z
          .string()
          .describe(
            "Detailed instruction for the planner, including the topic, user's current experience level, target goal/project, and pace/timeline",
          ),
      }),
      execute: async ({ instruction }: { instruction: string }) =>
        wrapTool(
          "delegateToPlanner",
          async () => {
            return runPlanner({ instruction, apiKey: key, supabase: supabase as any, userId, traceId });
          },
          supabase,
          userId,
          traceId,
          threadId,
          { instruction },
        ),
    }),

    readRoadmap: tool({
      description:
        "Read the full structure (phases, topics, subtopics) of a specific roadmap by its ID.",
      inputSchema: z.object({
        roadmap_id: z.string().describe("ID of the roadmap to read"),
      }),
      execute: async ({ roadmap_id }: { roadmap_id: string }) =>
        wrapTool(
          "readRoadmap",
          async () => {
            const { data: roadmap, error } = await supabase
              .from("roadmaps")
              .select("id,topic,summary")
              .eq("id", roadmap_id)
              .single();
            if (error) return { success: false, error: error.message };
            const { data: items } = await supabase
              .from("roadmap_items")
              .select("id,title,phase,parent_id,detail")
              .eq("roadmap_id", roadmap_id)
              .order("position");
            return { success: true, roadmap, items: items ?? [] };
          },
          supabase,
          userId,
          traceId,
          threadId,
          { roadmap_id },
        ),
    }),

    writeLessonForSubtopic: tool({
      description:
        "Research and write the full lesson (markdown content, images, and videos) for one roadmap sub-topic, given its id.",
      inputSchema: z.object({
        item_id: z.string().describe("The roadmap sub-topic id"),
      }),
      execute: async ({ item_id }: { item_id: string }) =>
        wrapTool(
          "writeLessonForSubtopic",
          () => writeLesson({ itemId: item_id, apiKey: key, supabase, userId, traceId }),
          supabase,
          userId,
          traceId,
          threadId,
          { item_id },
        ),
    }),
  };
}
