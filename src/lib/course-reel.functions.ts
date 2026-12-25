import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateCourseReel } from "@/lib/agents/course-reel.server";
import { getAiApiKey } from "@/lib/ai-gateway.server";
import { checkRateLimit } from "@/lib/rate-limit.server";

export const generateLessonReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        itemId: z.string().min(1).max(100),
        force: z.boolean().optional(),
        focus: z.string().max(240).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    try {
      await checkRateLimit(context.supabase, context.userId, "generate_lesson_reel", 40, 60);
    } catch {
      return { success: false, error: "Too many requests. Please try again in a moment." };
    }

    const key = getAiApiKey();
    if (!key) return { success: false, error: "AI is not configured." };

    return generateCourseReel({
      itemId: data.itemId,
      force: data.force ?? false,
      focus: data.focus ?? "",
      apiKey: key,
      supabase: context.supabase,
    });
  });
