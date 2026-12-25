import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Compass,
  Layers,
  ListChecks,
  Plus,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useFocusTimer } from "@/components/focus-timer";
import { RemiPanel } from "@/components/remi-dock";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  createTask,
  fetchGoals,
  fetchProfile,
  fetchRoadmapItems,
  fetchTasks,
  today,
  updateTask,
  type Task,
} from "@/lib/db";
import { fetchDueFlashcardCount } from "@/lib/srs.functions";
import { FlashcardReview } from "@/components/flashcard-review";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Today — Remispace" },
      { name: "description", content: "Your day at a glance: tasks and goal progress." },
      { property: "og:title", content: "Today — Remispace" },
      { property: "og:description", content: "Your day at a glance in Remispace." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const qc = useQueryClient();
  const day = today();
  const runFetchCardCount = useServerFn(fetchDueFlashcardCount);
  const { start: startTimer } = useFocusTimer();

  const { data: profile } = useQuery({
    queryKey: ["profile"],
    queryFn: fetchProfile,
  });
  const { data: tasks = [], isLoading: tasksLoading } = useQuery({
    queryKey: ["tasks"],
    queryFn: fetchTasks,
  });
  const { data: goals = [], isLoading: goalsLoading } = useQuery({
    queryKey: ["goals"],
    queryFn: fetchGoals,
  });
  const { data: roadmapItems = [], isLoading: itemsLoading } = useQuery({
    queryKey: ["roadmap-items"],
    queryFn: () => fetchRoadmapItems(),
  });
  const { data: dueCardData } = useQuery({
    queryKey: ["due-flashcard-count"],
    queryFn: async () => {
      try {
        return await runFetchCardCount();
      } catch {
        return { count: 0 };
      }
    },
  });

  const [newTask, setNewTask] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);

  const toggleTask = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) =>
      updateTask(id, { done, status: done ? "done" : "todo" }),
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<Task[]>(["tasks"]);
      qc.setQueryData<Task[]>(["tasks"], (old = []) =>
        old.map((t) => (t.id === id ? { ...t, done, status: done ? "done" : "todo" } : t)),
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(["tasks"], ctx.previous);
      toast.error("Couldn't update task.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const addTask = useMutation({
    mutationFn: (title: string) => createTask({ title, due_date: day }),
    onSuccess: () => {
      setNewTask("");
      void qc.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: () => toast.error("Couldn't add task."),
  });

  const todaysTasks = tasks.filter((t) => !t.due_date || t.due_date <= day);
  const openTasks = todaysTasks.filter((t) => !t.done);
  const doneToday = todaysTasks.length - openTasks.length;

  const dueCardCount = dueCardData?.count ?? 0;
  const nbaLoading = tasksLoading && itemsLoading;

  // Next Best Action Determination
  const nextBestAction = (() => {
    // 1. Overdue task
    const overdueTask = tasks.find((t) => !t.done && t.due_date && t.due_date < day);
    if (overdueTask) {
      return {
        category: "Overdue task",
        title: overdueTask.title,
        actionText: "Complete task",
        link: "/tasks",
      };
    }

    // 2. Due Flashcards
    if (dueCardCount > 0) {
      return {
        category: "Spaced Repetition",
        title: `${dueCardCount} card${dueCardCount === 1 ? "" : "s"} ready for review`,
        actionText: "Review now",
        onClick: () => setReviewOpen(true),
      };
    }

    // 3. Undone Roadmap Lesson
    const unreadItem = roadmapItems.find((item) => !item.done && item.content_status === "ready");
    if (unreadItem) {
      return {
        category: "Roadmap Lesson",
        title: unreadItem.title,
        actionText: "Study lesson",
        link: `/lesson/${unreadItem.id}`,
      };
    }

    // 4. Any Undone Roadmap Lesson
    const anyUndoneItem = roadmapItems.find((item) => !item.done);
    if (anyUndoneItem) {
      return {
        category: "Roadmap Lesson",
        title: anyUndoneItem.title,
        actionText: "Open lesson",
        link: `/lesson/${anyUndoneItem.id}`,
      };
    }

    // 5. Fallback
    return {
      category: "All Clear",
      title: "Everything pressing is done. Take a breath or explore a roadmap.",
      actionText: "View Roadmaps",
      link: "/roadmaps",
    };
  })();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = profile?.display_name?.trim().split(/\s+/)[0];
  const lessonsRemaining = roadmapItems.filter((i) => !i.done && Boolean(i.parent_id)).length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-8 sm:py-8 space-y-5 sm:space-y-6 pb-8 sm:pb-12">
      {/* Workspace Greeting & Quick Bento Stats */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" />
            <span>Your Calm Workspace</span>
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2.5">
          <Link
            to="/tasks"
            className="press rounded-2xl border border-border/70 bg-card/80 px-3 py-2 text-center sm:text-left transition-colors hover:border-primary/40"
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Open tasks
            </span>
            <span className="font-display text-base sm:text-lg font-bold tabular-nums">
              {openTasks.length}
            </span>
          </Link>
          <Link
            to="/roadmaps"
            className="press rounded-2xl border border-border/70 bg-card/80 px-3 py-2 text-center sm:text-left transition-colors hover:border-primary/40"
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Lessons left
            </span>
            <span className="font-display text-base sm:text-lg font-bold tabular-nums">
              {lessonsRemaining}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => (dueCardCount > 0 ? setReviewOpen(true) : undefined)}
            className={`press rounded-2xl border border-border/70 bg-card/80 px-3 py-2 text-center sm:text-left transition-colors ${
              dueCardCount > 0 ? "border-primary/35 bg-primary/8 hover:border-primary/60 cursor-pointer" : "cursor-default"
            }`}
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Due cards
            </span>
            <span className="inline-flex items-center gap-1 font-display text-base sm:text-lg font-bold tabular-nums text-primary">
              <Layers className="size-3.5" />
              {dueCardCount}
            </span>
          </button>
        </div>
      </header>

      {/* Pinned Next Best Action Card */}
      <section className="card-soft border-primary/30 bg-gradient-to-r from-primary/10 via-primary/5 to-card p-4 sm:p-5">
        {nbaLoading ? (
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <Skeleton className="size-10 rounded-2xl shrink-0" />
              <div className="space-y-2 flex-1">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-5 w-64 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-10 w-32 rounded-2xl hidden sm:block" />
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="rounded-2xl bg-primary/15 p-2.5 text-primary shrink-0">
                <Compass className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-block text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-primary">
                  Next Best Action · {nextBestAction.category}
                </span>
                <h3 className="font-display text-base sm:text-lg font-semibold text-foreground mt-0.5 leading-snug">
                  {nextBestAction.title}
                </h3>
              </div>
            </div>

            {nextBestAction.onClick ? (
              <Button
                onClick={nextBestAction.onClick}
                className="press rounded-2xl shrink-0 w-full sm:w-auto mt-1 sm:mt-0 font-bold"
              >
                {nextBestAction.actionText} <ArrowRight className="ml-1.5 size-4" />
              </Button>
            ) : (
              <Button asChild className="press rounded-2xl shrink-0 w-full sm:w-auto mt-1 sm:mt-0 font-bold">
                <Link to={nextBestAction.link ?? "#"}>
                  {nextBestAction.actionText} <ArrowRight className="ml-1.5 size-4" />
                </Link>
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Remi Chat Panel */}
      <RemiPanel />

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Today's List */}
        <section className="card-soft p-4 sm:p-6 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="size-4 sm:size-5 text-primary" />
              <h2 className="font-display text-base sm:text-lg font-semibold">Today's list</h2>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                {openTasks.length}
              </span>
              {doneToday > 0 && (
                <span className="hidden sm:inline-block rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {doneToday} done
                </span>
              )}
            </div>
            <Button asChild variant="ghost" size="sm" className="rounded-xl text-xs sm:text-sm text-muted-foreground">
              <Link to="/tasks">
                All tasks <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newTask.trim()) addTask.mutate(newTask.trim());
            }}
          >
            <Input
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              placeholder="Add a task for today…"
              className="h-11 sm:h-12 rounded-2xl text-sm"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!newTask.trim() || addTask.isPending}
              className="size-11 sm:size-12 shrink-0 press rounded-2xl"
              aria-label="Add task"
            >
              <Plus className="size-5" />
            </Button>
          </form>

          {tasksLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-11 w-full rounded-2xl" />
              ))}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {todaysTasks.slice(0, 8).map((task) => (
                <li
                  key={task.id}
                  className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-muted/60"
                >
                  <Checkbox
                    checked={task.done}
                    onCheckedChange={(v) => toggleTask.mutate({ id: task.id, done: Boolean(v) })}
                    className="rounded-md size-5"
                  />
                  <span
                    className={`text-sm leading-relaxed min-w-0 flex-1 ${
                      task.done ? "text-muted-foreground line-through" : "text-foreground"
                    }`}
                  >
                    {task.title}
                  </span>
                  {!task.done && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Focus on this task"
                      title="Start 25m focus session"
                      onClick={() => startTimer(25, task.title)}
                      className="rounded-xl text-muted-foreground opacity-70 sm:opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Timer className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
              {todaysTasks.length === 0 && (
                <li className="rounded-2xl bg-muted/40 px-4 py-8 text-center text-sm text-muted-foreground">
                  ✨ Your list is clear. Add one small step to begin.
                </li>
              )}
            </ul>
          )}
        </section>

        {/* Goals in Motion */}
        <section className="card-soft p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="size-4 sm:size-5 text-primary" />
              <h2 className="font-display text-base sm:text-lg font-semibold">Goals in motion</h2>
            </div>
            <Button asChild variant="ghost" size="sm" className="rounded-xl text-xs sm:text-sm text-muted-foreground">
              <Link to="/goals">
                All goals <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
          {goalsLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-2xl" />
              ))}
            </div>
          ) : (
            <ul className="space-y-3.5">
              {goals.slice(0, 4).map((goal) => (
                <li key={goal.id} className="rounded-2xl border border-border/60 bg-muted/20 p-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium">{goal.title}</span>
                    <span className="text-xs font-bold text-primary">{goal.progress}%</span>
                  </div>
                  <Progress value={goal.progress} className="mt-2 h-2 rounded-full" />
                </li>
              ))}
              {goals.length === 0 && (
                <li className="rounded-2xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
                  No active goals yet. Ask Remi to shape one.
                </li>
              )}
            </ul>
          )}
        </section>

      </div>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="rounded-3xl sm:max-w-lg p-6">
          <DialogHeader className="pb-1">
            <DialogTitle className="font-display text-lg font-bold">
              Spaced Repetition Review
            </DialogTitle>
          </DialogHeader>
          <FlashcardReview onComplete={() => setReviewOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
