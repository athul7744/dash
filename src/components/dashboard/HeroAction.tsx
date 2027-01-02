"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass, NotebookPen, type LucideIcon } from "lucide-react";

import type { Task } from "@/lib/powersync/AppSchema";
import { stripRefs } from "@/lib/links/tokens";
import { getApp } from "@/lib/shared/apps";

import { EntityPopup } from "@/components/command/EntityPopup";

import { GET_STARTED_ID } from "./GetStarted";

type TaskRow = Task & { id: string };
/** The nudge kinds HeroAction renders (mood variants are handled by the hero). */
type ActionKind = "start" | "task" | "plan" | "track" | "journal";

function scrollToId(id: string, focusSelector?: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  if (focusSelector) {
    window.setTimeout(() => {
      document.querySelector<HTMLElement>(focusSelector)?.focus();
    }, 450);
  }
}

const CONFIG: Record<ActionKind, { app: string; icon: LucideIcon; label: string }> = {
  start: { app: "home", icon: Compass, label: "Get started" },
  task: { app: "tasks", icon: getApp("tasks").icon, label: "Do this next" },
  plan: { app: "tasks", icon: getApp("tasks").icon, label: "Plan your day" },
  track: { app: "tracker", icon: getApp("tracker").icon, label: "Log your time" },
  journal: { app: "notes", icon: NotebookPen, label: "Reflect on your day" },
};

/**
 * The hero's contextual nudge (everything except mood, which the hero renders
 * as the picker). Tapping opens the most-relevant task, scrolls to the matching
 * dashboard section, or navigates to the app.
 */
export function HeroAction({ kind, topTask }: { kind: ActionKind; topTask: TaskRow | null }) {
  const router = useRouter();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const { app, icon: Icon, label } = CONFIG[kind];
  const sub = kind === "task" ? stripRefs(topTask?.title || "") || "Untitled task" : kind === "start" ? "One thing to try in each app" : null;

  const handleClick = () => {
    switch (kind) {
      case "start":
        scrollToId(GET_STARTED_ID);
        break;
      case "task":
        if (topTask) setOpenTaskId(topTask.id);
        else scrollToId("today-tasks");
        break;
      case "plan":
        scrollToId("today-tasks", "#dashboard-quick-add");
        break;
      case "track":
        router.push("/tracker/week");
        break;
      case "journal":
        scrollToId("journal");
        break;
    }
  };

  return (
    <>
      <button
        type="button"
        data-app={app}
        onClick={handleClick}
        className="group flex min-h-[46px] items-center gap-3 rounded-full pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid size-[42px] shrink-0 place-items-center rounded-full bg-app/20 text-app">
          <Icon className="size-[23px]" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-heading text-lg leading-tight font-bold text-foreground">{label}</span>
          {sub ? <span className="max-w-[15rem] truncate font-serif text-sm leading-tight text-muted-foreground">{sub}</span> : null}
        </span>
        <ArrowRight className="size-[18px] shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>

      <EntityPopup
        item={openTaskId ? { kind: "task", id: openTaskId } : null}
        onOpenChange={(next) => { if (!next) setOpenTaskId(null); }}
      />
    </>
  );
}
