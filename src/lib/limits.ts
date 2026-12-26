import { fetchSubscription, fetchUsage, type Subscription, type UsageLog } from "@/lib/db";
import { startOfWeek, format } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const LIMITS = {
  FREE: {
    ROADMAPS_PER_WEEK: 2,
    NOTEBOOKS_PER_WEEK: 5,
    DEEP_RESEARCH_PER_WEEK: 2,
    WHITEBOARD_VIDEOS_PER_DAY: 8,
    WHITEBOARD_RENDERS_PER_DAY: 4,
    MAX_FILE_SIZE_MB: 15,
  },
  PREMIUM: {
    ROADMAPS_PER_WEEK: 10,
    NOTEBOOKS_PER_WEEK: 15,
    DEEP_RESEARCH_PER_WEEK: 5,
    WHITEBOARD_VIDEOS_PER_DAY: 40,
    WHITEBOARD_RENDERS_PER_DAY: 25,
    MAX_FILE_SIZE_MB: 50,
  },
};

export function isSubscriptionPremium(sub: Subscription | null | undefined): boolean {
  if (!sub) return false;
  const isPaidTier =
    sub.tier === "weekly" || sub.tier === "monthly" || sub.tier === "pro" || sub.tier === "premium";
  if (!isPaidTier) return false;

  const now = new Date();

  // If subscription has an expiration date, verify that current_period_end is still valid
  const hasNotExpired = !sub.current_period_end || new Date(sub.current_period_end) > now;
  const isActive = sub.status === "active" && hasNotExpired;

  const isValidTrial =
    sub.status === "trialing" &&
    sub.trial_ends_at != null &&
    new Date(sub.trial_ends_at) > now;

  return isActive || isValidTrial;
}

export function getCurrentWeekStart() {
  return format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
}

export async function getRemainingLimits() {
  const [sub, usage] = await Promise.all([
    fetchSubscription().catch(() => null),
    fetchUsage(getCurrentWeekStart()).catch(() => null),
  ]);

  const isPremium = isSubscriptionPremium(sub);
  const limits = isPremium ? LIMITS.PREMIUM : LIMITS.FREE;

  const roadmapsUsed = usage?.roadmaps_generated || 0;
  const notebooksUsed = usage?.notebooks_created || 0;
  const deepResearchUsed = usage?.deep_research_used || 0;

  return {
    isPremium,
    tier: sub?.tier || "free",
    roadmaps: {
      used: roadmapsUsed,
      limit: limits.ROADMAPS_PER_WEEK,
      remaining: Math.max(0, limits.ROADMAPS_PER_WEEK - roadmapsUsed),
      canCreate: roadmapsUsed < limits.ROADMAPS_PER_WEEK,
    },
    notebooks: {
      used: notebooksUsed,
      limit: limits.NOTEBOOKS_PER_WEEK,
      remaining: Math.max(0, limits.NOTEBOOKS_PER_WEEK - notebooksUsed),
      canCreate: notebooksUsed < limits.NOTEBOOKS_PER_WEEK,
    },
    deepResearch: {
      used: deepResearchUsed,
      limit: limits.DEEP_RESEARCH_PER_WEEK,
      remaining: Math.max(0, limits.DEEP_RESEARCH_PER_WEEK - deepResearchUsed),
      canCreate: deepResearchUsed < limits.DEEP_RESEARCH_PER_WEEK,
    },
    maxFileSizeMb: limits.MAX_FILE_SIZE_MB,
  };
}

export async function getRemainingLimitsServer(supabase: SupabaseClient<Database>, userId: string) {
  const weekStart = getCurrentWeekStart();
  const [subRes, usageRes] = await Promise.all([
    supabase.from("subscriptions").select("*").eq("user_id", userId).maybeSingle(),
    supabase
      .from("usage_logs")
      .select("*")
      .eq("user_id", userId)
      .eq("week_start_date", weekStart)
      .maybeSingle(),
  ]);

  const sub = subRes.data;
  const usage = usageRes.data;

  const isPremium = isSubscriptionPremium(sub);
  const limits = isPremium ? LIMITS.PREMIUM : LIMITS.FREE;

  const roadmapsUsed = usage?.roadmaps_generated || 0;
  const notebooksUsed = usage?.notebooks_created || 0;
  const deepResearchUsed = usage?.deep_research_used || 0;

  return {
    isPremium,
    tier: sub?.tier || "free",
    roadmaps: {
      used: roadmapsUsed,
      limit: limits.ROADMAPS_PER_WEEK,
      remaining: Math.max(0, limits.ROADMAPS_PER_WEEK - roadmapsUsed),
      canCreate: roadmapsUsed < limits.ROADMAPS_PER_WEEK,
    },
    notebooks: {
      used: notebooksUsed,
      limit: limits.NOTEBOOKS_PER_WEEK,
      remaining: Math.max(0, limits.NOTEBOOKS_PER_WEEK - notebooksUsed),
      canCreate: notebooksUsed < limits.NOTEBOOKS_PER_WEEK,
    },
    deepResearch: {
      used: deepResearchUsed,
      limit: limits.DEEP_RESEARCH_PER_WEEK,
      remaining: Math.max(0, limits.DEEP_RESEARCH_PER_WEEK - deepResearchUsed),
      canCreate: deepResearchUsed < limits.DEEP_RESEARCH_PER_WEEK,
    },
    maxFileSizeMb: limits.MAX_FILE_SIZE_MB,
  };
}
