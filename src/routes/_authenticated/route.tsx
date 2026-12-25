import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { fetchProfile } from "@/lib/db";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    // Fast local session check avoids a blocking round-trip on every tab switch.
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw redirect({ to: "/auth", search: { mode: "signin" } });
    }

    const user = await context.queryClient.ensureQueryData({
      queryKey: ["auth-user"],
      queryFn: async () => {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return null;
        return data.user;
      },
      staleTime: 60_000,
    });

    if (!user) throw redirect({ to: "/auth", search: { mode: "signin" } });

    // Onboarding gate — shares the cached ["profile"] query with AppShell & Settings
    // so navigating between authenticated routes is instantaneous.
    if (location.pathname !== "/onboarding") {
      const profile = await context.queryClient.ensureQueryData({
        queryKey: ["profile"],
        queryFn: fetchProfile,
        staleTime: 60_000,
      });
      if (!profile?.onboarded) throw redirect({ to: "/onboarding" });
    }

    return { user };
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
