import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  ChevronRight,
  Compass,
  FileText,
  Folder,
  LayoutDashboard,
  Library,
  ListChecks,
  LogOut,
  MessageCircle,
  MessagesSquare,
  Moon,
  Notebook,
  Plus,
  Search,
  Settings,
  Sparkle,
  Sparkles,
  Star,
  Sun,
  Target,
  Timer,
  Trash2,
  Video,
  Activity,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import remiLogo from "@/assets/remi.png";
import { RemispaceBrand } from "@/components/brand";
import {
  FocusTimerButton,
  FocusTimerChip,
  FocusTimerProvider,
  useFocusTimer,
} from "@/components/focus-timer";
import { RemiDock } from "@/components/remi-dock";
import { useTheme } from "@/components/theme-provider";
import { TopicProvider } from "@/lib/topic-context";
import { isSubscriptionPremium } from "@/lib/limits";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import {
  createPage,
  createThread,
  deleteThread,
  fetchGoals,
  fetchPages,
  fetchProfile,
  fetchRoadmaps,
  fetchSubscription,
  fetchTasks,
  fetchThreads,
  type Page,
} from "@/lib/db";

const navItems = [
  { title: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { title: "Tasks", to: "/tasks", icon: ListChecks },
  { title: "Goals", to: "/goals", icon: Target },
  { title: "Roadmaps", to: "/roadmaps", icon: Compass },
  { title: "Videos", to: "/videos", icon: Video },
  { title: "Library", to: "/library", icon: Library },
] as const;

const SIDEBAR_WIDTH_KEY = "remispace.sidebar.width";
const MIN_SIDEBAR = 190;
const MAX_SIDEBAR = 420;

export function AppShell({ children }: { children: React.ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(256);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const stored = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (stored >= MIN_SIDEBAR && stored <= MAX_SIDEBAR) setSidebarWidth(stored);
  }, []);

  const persistWidth = useCallback((width: number) => {
    setSidebarWidth(width);
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hideMobileDockBar =
    pathname.startsWith("/conversation") ||
    pathname.startsWith("/lesson") ||
    pathname.startsWith("/page") ||
    pathname.startsWith("/material") ||
    pathname.startsWith("/onboarding");

  const mobilePageTitle =
    navItems.find((item) => pathname === item.to)?.title ??
    (pathname.startsWith("/study")
      ? "Study Place"
      : pathname.startsWith("/conversation")
        ? "Remi AI"
        : pathname.startsWith("/settings")
          ? "Settings"
          : pathname.startsWith("/pricing")
            ? "Upgrade"
            : pathname.startsWith("/activity")
              ? "Activity"
              : "Remispace");

  return (
    <FocusTimerProvider>
      <TopicProvider>
        <SidebarProvider style={{ "--sidebar-width": `${sidebarWidth}px` } as React.CSSProperties}>
          <div className="flex min-h-screen w-full bg-background">
            <WorkspaceSidebar />
            <SidebarResizer width={sidebarWidth} onWidth={persistWidth} />
            <SidebarInset className="bg-background flex flex-col min-h-screen">
              <header className="sticky top-0 z-20 flex h-14 sm:h-16 items-center gap-1.5 sm:gap-2 border-b border-border/70 bg-background/85 px-3 sm:px-4 backdrop-blur-xl">
                {/* Top Left: Sidebar Toggle */}
                <SidebarTrigger className="size-9 sm:size-10 rounded-xl [&>svg]:size-5 shrink-0" />

                {/* Mobile Title */}
                <span className="font-display text-sm font-bold truncate md:hidden">
                  {mobilePageTitle}
                </span>

                {/* Desktop Search pill with shortcut hint */}
                <Button
                  variant="secondary"
                  onClick={() => setPaletteOpen(true)}
                  className="ml-1 hidden h-10 gap-2.5 rounded-2xl px-3.5 text-muted-foreground hover:text-foreground sm:inline-flex"
                >
                  <Search className="size-4.5" />
                  <span className="text-sm font-medium">Search</span>
                  <kbd className="hidden lg:inline-flex items-center rounded-md border border-border/70 bg-background/70 px-1.5 py-0.5 font-mono text-[12.5px] text-muted-foreground">
                    ⌘K
                  </kbd>
                </Button>

                <div className="flex-1" />

                {/* Mobile Search Icon */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Search workspace"
                  className="size-9 rounded-xl text-muted-foreground sm:hidden"
                >
                  <Search className="size-4.5" />
                </Button>

                {/* Study Place Button - Desktop & Tablet */}
                <Button
                  variant="secondary"
                  asChild
                  className="hidden md:inline-flex h-10 gap-2 rounded-2xl px-3.5 text-muted-foreground hover:text-foreground"
                >
                  <Link to="/study">
                    <BookOpen className="size-4.5" />
                    <span className="text-sm font-medium">Study Place</span>
                  </Link>
                </Button>

                {/* Focus Timer */}
                <div>
                  <FocusTimerButton />
                </div>

                {/* Light / Dark Mode Toggle */}
                <ThemeToggleButton />

                {/* Top Right: Profile Button */}
                <AccountMenu />
              </header>

              <main className={`flex-1 min-h-0 flex flex-col ${hideMobileDockBar ? "" : "pb-20 md:pb-0"}`}>
                {children}
              </main>
            </SidebarInset>
          </div>
          {!hideMobileDockBar && <MobileBottomNav pathname={pathname} />}
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
          <FocusTimerChip />
          <RemiDock />
        </SidebarProvider>
      </TopicProvider>
    </FocusTimerProvider>
  );
}

function MobileBottomNav({ pathname }: { pathname: string }) {
  const items = [
    { title: "Today", to: "/dashboard", icon: LayoutDashboard, match: (p: string) => p === "/dashboard" },
    { title: "Tasks", to: "/tasks", icon: ListChecks, match: (p: string) => p === "/tasks" },
    { title: "Ask Remi", to: "/conversation", icon: Sparkles, match: (p: string) => p.startsWith("/conversation"), accent: true },
    { title: "Roadmaps", to: "/roadmaps", icon: Compass, match: (p: string) => p.startsWith("/roadmap") },
    { title: "Study", to: "/study", icon: BookOpen, match: (p: string) => p === "/study" || p === "/library" },
  ] as const;

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-background/92 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-1.5">
        {items.map((item) => {
          const active = item.match(pathname);
          const isAccent = "accent" in item && item.accent;
          return (
            <Link
              key={item.to}
              to={item.to}
              {...(item.to === "/conversation" ? { search: {} } : {})}
              className={`press flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[12.5px] font-medium transition-all ${
                isAccent
                  ? "text-primary"
                  : active
                    ? "text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span
                className={`flex size-8 items-center justify-center rounded-xl transition-all ${
                  isAccent
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : active
                      ? "bg-primary/15 text-primary"
                      : ""
                }`}
              >
                <item.icon className="size-4.5" />
              </span>
              <span className="truncate leading-none mt-0.5">{item.title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function WorkspaceSidebar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();
  const { data: pages = [] } = useQuery({ queryKey: ["pages"], queryFn: fetchPages });

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Page[]>();
    for (const p of pages) {
      const key = p.parent_id ?? null;
      const list = map.get(key);
      if (list) list.push(p);
      else map.set(key, [p]);
    }
    return map;
  }, [pages]);
  const roots = childrenByParent.get(null) ?? [];
  const favorites = useMemo(() => pages.filter((p) => p.is_favorite), [pages]);

  const handleMobileNav = (e: React.MouseEvent) => {
    if (!isMobile) return;
    const target = e.target as HTMLElement;
    if (target.closest("a, button:not([aria-label='Expand']):not([aria-label='Collapse'])")) {
      setOpenMobile(false);
    }
  };

  async function addPage(parentId: string | null) {
    const page = await createPage({ parent_id: parentId });
    await queryClient.invalidateQueries({ queryKey: ["pages"] });
    if (isMobile) setOpenMobile(false);
    navigate({ to: "/page/$pageId", params: { pageId: page.id } });
  }

  const { data: subscription } = useQuery({
    queryKey: ["subscription"],
    queryFn: fetchSubscription,
    staleTime: 60_000,
  });
  const isPremium = isSubscriptionPremium(subscription);

  return (
    <Sidebar collapsible="icon" className="border-border/70">
      <SidebarHeader onClick={handleMobileNav}>
        <div className="flex items-center gap-2 px-1 py-1.5">
          <Link to="/dashboard" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
            <div className="hidden group-data-[collapsible=icon]:block">
              <img src={remiLogo} alt="Remi" width={32} height={32} className="size-8 shrink-0 object-contain" />
            </div>
            <div className="flex items-center gap-2 group-data-[collapsible=icon]:hidden">
              <RemispaceBrand size="md" />
            </div>
          </Link>
          <div className="group-data-[collapsible=icon]:hidden">
            {isPremium ? (
              <span className="rounded bg-primary px-1.5 py-0.5 text-[12.5px] font-bold uppercase tracking-wider text-primary-foreground shadow-sm">
                Pro
              </span>
            ) : (
              <Link
                to="/pricing"
                className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[12.5px] font-bold uppercase tracking-wider text-primary shadow-sm hover:bg-primary/20 transition-colors"
              >
                Upgrade
              </Link>
            )}
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent onClick={handleMobileNav}>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === item.to}
                    tooltip={item.title}
                    className="h-10 rounded-xl text-[18.75px] [&>svg]:size-5"
                  >
                    <Link to={item.to}>
                      <item.icon className="size-5" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <ConversationsGroup />

        {favorites.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[16.25px]">Favorites</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {favorites.map((page) => (
                  <SidebarMenuItem key={page.id}>
                    <SidebarMenuButton
                      asChild
                      tooltip={page.title}
                      className="h-10 rounded-xl text-[18.75px] [&>svg]:size-5"
                    >
                      <Link to="/page/$pageId" params={{ pageId: page.id }}>
                        <Star className="size-4.5 text-primary" />
                        <span className="truncate">{page.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        <SidebarGroup>
          <SidebarGroupLabel className="text-[16.25px]">Notebooks</SidebarGroupLabel>
          <SidebarGroupAction title="New page" onClick={() => void addPage(null)}>
            <Plus className="size-4" />
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              {roots.map((page) => (
                <PageTreeItem
                  key={page.id}
                  page={page}
                  childrenByParent={childrenByParent}
                  pathname={pathname}
                  depth={0}
                />
              ))}
              {roots.length === 0 && (
                <p className="px-2 py-1.5 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                  No pages yet — start one.
                </p>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter onClick={handleMobileNav}>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Settings"
              className="h-10 rounded-xl text-[18.75px] [&>svg]:size-5"
            >
              <Link to="/settings">
                <Settings className="size-5" />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function PageTreeItem({
  page,
  childrenByParent,
  pathname,
  depth,
}: {
  page: Page;
  childrenByParent: Map<string | null, Page[]>;
  pathname: string;
  depth: number;
}) {
  const children = childrenByParent.get(page.id) ?? [];
  const [open, setOpen] = useState(false);
  const active = pathname === `/page/${page.id}`;

  return (
    <>
      <SidebarMenuItem>
        <div className="flex items-center">
          {children.length > 0 ? (
            <button
              type="button"
              aria-label={open ? "Collapse" : "Expand"}
              onClick={() => setOpen((v) => !v)}
              className="mr-0.5 rounded-md p-0.5 text-muted-foreground hover:bg-sidebar-accent group-data-[collapsible=icon]:hidden"
            >
              <ChevronRight
                className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`}
              />
            </button>
          ) : (
            <span className="mr-0.5 w-[18px] group-data-[collapsible=icon]:hidden" />
          )}
          <SidebarMenuButton
            asChild
            isActive={active}
            tooltip={page.title}
            className="h-10 rounded-xl text-[18.75px] [&>svg]:size-5"
            style={{ paddingLeft: depth ? 8 + depth * 8 : undefined }}
          >
            <Link to="/page/$pageId" params={{ pageId: page.id }}>
              {children.length > 0 ? (
                <Folder className="size-4 shrink-0 text-muted-foreground" />
              ) : page.icon && page.icon !== "📄" && page.icon !== "📁" ? (
                <span className="text-sm leading-none">{page.icon}</span>
              ) : (
                <FileText className="size-4 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">{page.title}</span>
            </Link>
          </SidebarMenuButton>
        </div>
      </SidebarMenuItem>
      {open &&
        children.map((child) => (
          <PageTreeItem
            key={child.id}
            page={child}
            childrenByParent={childrenByParent}
            pathname={pathname}
            depth={depth + 1}
          />
        ))}
    </>
  );
}

function ThemeToggleButton() {
  const { isDark, toggleTheme } = useTheme();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode (Butter)" : "Switch to dark mode (Obsidian Gold)"}
      title={isDark ? "Light mode (Butter)" : "Dark mode (Obsidian Gold)"}
      className="size-9 sm:size-10 rounded-xl sm:rounded-2xl text-muted-foreground hover:text-foreground"
    >
      {isDark ? <Sun className="size-4.5 sm:size-5 text-primary" /> : <Moon className="size-4.5 sm:size-5" />}
    </Button>
  );
}

function AccountMenu() {
  const { user } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: fetchProfile });

  const label = profile?.display_name || user?.email || "You";
  const initials = label.slice(0, 2).toUpperCase();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    toast.success("Signed out — see you soon.");
    navigate({ to: "/auth", search: { mode: "signin" }, replace: true });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full">
          <Avatar className="size-8">
            <AvatarFallback className="bg-accent text-xs text-accent-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-2xl">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
          {label}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="rounded-xl">
          <Link to="/activity">
            <Activity className="size-5" /> My Activity
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="rounded-xl">
          <Link to="/settings">
            <Settings className="size-5" /> Settings & themes
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void signOut()} className="rounded-xl">
          <LogOut className="size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { start } = useFocusTimer();
  const { data: pages = [] } = useQuery({ queryKey: ["pages"], queryFn: fetchPages });
  const { data: tasks = [] } = useQuery({
    queryKey: ["tasks"],
    queryFn: fetchTasks,
    enabled: open,
  });
  const { data: goals = [] } = useQuery({
    queryKey: ["goals"],
    queryFn: fetchGoals,
    enabled: open,
  });
  const { data: roadmaps = [] } = useQuery({
    queryKey: ["roadmaps"],
    queryFn: fetchRoadmaps,
    enabled: open,
  });
  const { data: threads = [] } = useQuery({
    queryKey: ["threads"],
    queryFn: fetchThreads,
    enabled: open,
  });

  function go(fn: () => void) {
    onOpenChange(false);
    fn();
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search roadmaps, tasks, goals, notes, conversations…" />
      <CommandList className="max-h-[60vh]">
        <CommandEmpty>Nothing matched that.</CommandEmpty>

        <CommandGroup heading="Quick actions">
          <CommandItem
            value="start focus session timer study 25 minutes pomodoro"
            onSelect={() => go(() => start(25, "Focus session"))}
          >
            <Timer className="size-4" />
            Start a 25-minute focus session
          </CommandItem>
          <CommandItem
            value="new page note notebook write"
            onSelect={() =>
              go(() => {
                void createPage({}).then(async (page) => {
                  await queryClient.invalidateQueries({ queryKey: ["pages"] });
                  navigate({ to: "/page/$pageId", params: { pageId: page.id } });
                });
              })
            }
          >
            <Notebook className="size-4" />
            New note page
          </CommandItem>
          <CommandItem
            value="new conversation ask remi chat agent"
            onSelect={() =>
              go(() => {
                void createThread().then(async (thread) => {
                  const { data } = await supabase.auth.getSession();
                  const userId = data.session?.user?.id;
                  setStoredActiveThreadId(userId, thread.id);
                  await queryClient.invalidateQueries({ queryKey: ["threads"] });
                  navigate({
                    to: "/conversation/$threadId",
                    params: { threadId: thread.id },
                    search: {},
                  });
                });
              })
            }
          >
            <Sparkle className="size-4" />
            New conversation with Remi
          </CommandItem>
        </CommandGroup>

        <CommandGroup heading="Go to">
          {navItems.map((item) => (
            <CommandItem
              key={item.to}
              value={item.title}
              onSelect={() => go(() => navigate({ to: item.to }))}
            >
              <item.icon className="size-5" />
              {item.title}
            </CommandItem>
          ))}
        </CommandGroup>

        {roadmaps.length > 0 && (
          <CommandGroup heading="Roadmaps">
            {roadmaps.map((roadmap) => (
              <CommandItem
                key={roadmap.id}
                value={`roadmap ${roadmap.topic} ${roadmap.summary ?? ""}`}
                onSelect={() =>
                  go(() =>
                    navigate({ to: "/roadmap/$roadmapId", params: { roadmapId: roadmap.id } }),
                  )
                }
              >
                <Compass className="size-4 text-primary" />
                <span className="truncate">{roadmap.topic}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {tasks.length > 0 && (
          <CommandGroup heading="Tasks">
            {tasks.slice(0, 40).map((task) => (
              <CommandItem
                key={task.id}
                value={`task ${task.title} ${task.notes ?? ""} ${task.tags.join(" ")}`}
                onSelect={() => go(() => navigate({ to: "/tasks" }))}
              >
                <ListChecks className="size-4" />
                <span
                  className={`truncate ${task.done ? "text-muted-foreground line-through" : ""}`}
                >
                  {task.title}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {goals.length > 0 && (
          <CommandGroup heading="Goals">
            {goals.map((goal) => (
              <CommandItem
                key={goal.id}
                value={`goal ${goal.title} ${goal.description ?? ""}`}
                onSelect={() => go(() => navigate({ to: "/goals" }))}
              >
                <Target className="size-4" />
                <span className="truncate">{goal.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {pages.length > 0 && (
          <CommandGroup heading="Notebook">
            {pages.map((page) => (
              <CommandItem
                key={page.id}
                value={`page note ${page.icon} ${page.title}`}
                onSelect={() =>
                  go(() => navigate({ to: "/page/$pageId", params: { pageId: page.id } }))
                }
              >
                <Notebook className="size-4" />
                <span className="truncate">{page.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {threads.length > 0 && (
          <CommandGroup heading="Conversations">
            {threads.map((thread) => (
              <CommandItem
                key={thread.id}
                value={`conversation chat ${thread.title}`}
                onSelect={() =>
                  go(() =>
                    navigate({
                      to: "/conversation/$threadId",
                      params: { threadId: thread.id },
                      search: {},
                    }),
                  )
                }
              >
                <MessageCircle className="size-4" />
                <span className="truncate">{thread.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

/** Thin vertical handle that lets the user drag the sidebar wider or narrower. */
function SidebarResizer({ width, onWidth }: { width: number; onWidth: (width: number) => void }) {
  const { open, setOpen, isMobile } = useSidebar();
  const dragging = useRef(false);

  useEffect(() => {
    function move(e: PointerEvent) {
      if (!dragging.current) return;
      e.preventDefault();
      const x = e.clientX;
      if (x < MIN_SIDEBAR - 60) {
        if (open) setOpen(false);
        return;
      }
      if (!open) setOpen(true);
      onWidth(Math.round(Math.min(MAX_SIDEBAR, Math.max(MIN_SIDEBAR, x))));
    }
    function up() {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.classList.remove("sidebar-resizing");
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [open, setOpen, onWidth]);

  if (isMobile) return null;

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      title="Drag to resize"
      onPointerDown={() => {
        dragging.current = true;
        document.body.classList.add("sidebar-resizing");
      }}
      onDoubleClick={() => onWidth(256)}
      className="group fixed inset-y-0 z-30 hidden w-2 cursor-col-resize md:block"
      style={{ left: open ? width - 4 : 44 }}
    >
      <span className="mx-auto block h-full w-[2px] bg-transparent transition-colors group-hover:bg-primary/40" />
    </div>
  );
}

import { setStoredActiveThreadId } from "@/lib/thread-storage";

function ConversationsGroup() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isConversationActive = pathname.startsWith("/conversation");
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (isConversationActive) {
      setOpen(true);
    }
  }, [isConversationActive]);

  const { data: threads = [] } = useQuery({
    queryKey: ["threads"],
    queryFn: fetchThreads,
    staleTime: 30000,
  });

  const deleteThreadMutation = useMutation({
    mutationFn: (id: string) => deleteThread(id),
    onSuccess: async (_, deletedId) => {
      toast.success("Conversation deleted");
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user?.id;
      const remaining = threads.filter((t) => t.id !== deletedId);
      if (remaining.length > 0 && remaining[0]) {
        setStoredActiveThreadId(userId, remaining[0].id);
      } else {
        setStoredActiveThreadId(userId, null);
      }
      void queryClient.invalidateQueries({ queryKey: ["threads"] });
      if (pathname === `/conversation/${deletedId}`) {
        navigate({ to: "/dashboard" });
      }
    },
  });

  const { isMobile, setOpenMobile } = useSidebar();

  async function startNew() {
    const thread = await createThread();
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    setStoredActiveThreadId(userId, thread.id);
    await queryClient.invalidateQueries({ queryKey: ["threads"] });
    if (isMobile) setOpenMobile(false);
    navigate({
      to: "/conversation/$threadId",
      params: { threadId: thread.id },
      search: {},
    });
  }

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Conversations"
              isActive={pathname.startsWith("/conversation")}
              onClick={() => setOpen((v) => !v)}
              className="h-10 rounded-xl text-[18.75px] [&>svg]:size-5"
            >
              <MessagesSquare className="size-5" />
              <span>Conversations</span>
              <ChevronRight
                className={`ml-auto size-4 transition-transform group-data-[collapsible=icon]:hidden ${
                  open ? "rotate-90" : ""
                }`}
              />
            </SidebarMenuButton>
          </SidebarMenuItem>

          {open && (
            <>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => void startNew()}
                  tooltip="New conversation"
                  className="h-9 rounded-xl pl-6 text-[17.5px] text-muted-foreground [&>svg]:size-4"
                >
                  <Plus className="size-4" />
                  <span>New conversation</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {threads.map((thread) => (
                <SidebarMenuItem key={thread.id} className="group/item flex items-center pr-1">
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === `/conversation/${thread.id}`}
                    tooltip={thread.title}
                    className="h-9 min-w-0 flex-1 rounded-xl pl-6 text-[17.5px] [&>svg]:size-4"
                  >
                    <Link to="/conversation/$threadId" params={{ threadId: thread.id }} search={{}}>
                      <MessageCircle className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{thread.title}</span>
                    </Link>
                  </SidebarMenuButton>
                  <div className="flex items-center opacity-70 sm:opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100 group-data-[collapsible=icon]:hidden">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete conversation"
                      title="Delete conversation"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        deleteThreadMutation.mutate(thread.id);
                      }}
                      className="size-7 shrink-0 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </SidebarMenuItem>
              ))}
              {threads.length === 0 && (
                <p className="px-6 py-1.5 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                  No conversations yet.
                </p>
              )}
            </>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
