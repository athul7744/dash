"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, ChevronRight, Eraser, X, type LucideIcon } from "lucide-react";

import { useCapture } from "@/components/capture/CaptureProvider";
import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { RemoveStartersDialog, useStarterSet } from "@/components/settings/RemoveStarters";
import { EntityTile } from "@/components/shell/EntityTile";
import { useCachedQuery } from "@/hooks/use-cached-query";
import { useFirstRunStage } from "@/hooks/use-first-run";
import { getApp } from "@/lib/shared/apps";
import { dayApp, graphApp, guideApp, tagsApp } from "@/lib/shared/destinations";
import { TRIED_SQL } from "@/lib/shared/starter-id";
import { cn } from "@/lib/shared/utils";

import { DASH_LINK, DashSection } from "./DashSection";

export const GET_STARTED_ID = "get-started";

type Tried = Record<"task" | "hours" | "mood" | "note" | "kept" | "event" | "tag" | "link", number>;

const ROW = "flex min-h-[62px] w-full py-2 items-center gap-3.5 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** After the welcome: one thing to try in each app, until it is hidden. */
export function GetStarted() {
  const [stage] = useFirstRunStage();
  return stage === "starting" ? <List /> : null;
}

function List() {
  const [, setStage] = useFirstRunStage();
  const openCapture = useCapture();
  const [removing, setRemoving] = useState(false);
  const { examples } = useStarterSet();
  const { data, isLoading } = useCachedQuery<Tried>(TRIED_SQL);
  const tried = data[0];

  const steps: { app: string; icon?: LucideIcon; done: boolean; title: string; text: string; to: string | (() => void) }[] = [
    { app: "tasks", done: Boolean(tried?.task), title: "Add a task", text: "Something to do today.", to: "/tasks?new=1" },
    { app: "tracker", done: Boolean(tried?.hours), title: "Paint your hours", text: "Pick an activity, then drag across the hours.", to: "/tracker/week" },
    { app: "day", icon: dayApp.icon, done: Boolean(tried?.mood), title: "Say how today feels", text: "On today’s page, with your journal.", to: dayApp.href },
    { app: "notes", done: Boolean(tried?.note), title: "Write a note", text: "Type / to see what fits in it.", to: "/notes?new=1" },
    { app: "bookmarks", done: Boolean(tried?.kept), title: "Keep a link or a quote", text: "Paste it into Capture.", to: openCapture },
    { app: "events", done: Boolean(tried?.event), title: "Track something that repeats", text: "A haircut, a filter, a call home.", to: "/events?new=1" },
    { app: "tags", icon: tagsApp.icon, done: Boolean(tried?.tag), title: "Tag something", text: "Press the tag icon on any item. Tags shows all that share one.", to: tagsApp.href },
    { app: "graph", icon: graphApp.icon, done: Boolean(tried?.link), title: "Link two things", text: "Type [[ in a note. Graph draws every link.", to: graphApp.href },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const allDone = doneCount === steps.length;

  return (
    <DashSection
      app="home"
      id={GET_STARTED_ID}
      label={allDone ? "You know your way around" : "Get started"}
      action={isLoading ? null : <span className="text-sm text-foreground/75 tabular-nums">{doneCount} of {steps.length}</span>}
    >
      <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div className="h-full origin-left rounded-full bg-app transition-transform duration-500" style={{ transform: `scaleX(${doneCount / steps.length})` }} />
      </div>
      <ul className="mt-2 divide-y divide-border">
        {steps.map(({ app, icon, done, title, text, to }) => {
          const body: ReactNode = (
            <>
              <EntityTile app={app} icon={icon ?? getApp(app).icon} size={38} />
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[17px] leading-snug font-medium", done && "text-foreground/60")}>{title}</span>
                <span className="block text-sm text-foreground/75">{text}</span>
              </span>
              {done ? (
                <span role="img" aria-label="Done" className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                  <DrawnCheck on className="size-3.5" />
                </span>
              ) : (
                <ChevronRight className="size-5 shrink-0 text-foreground/60" aria-hidden />
              )}
            </>
          );
          return <li key={title}>{typeof to === "string" ? <Link href={to} className={ROW}>{body}</Link> : <button type="button" onClick={to} className={ROW}>{body}</button>}</li>;
        })}
      </ul>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-5">
        <Link href={guideApp.href} className={DASH_LINK}>
          <BookOpen aria-hidden />
          How Dash works
        </Link>
        <button type="button" onClick={() => setStage("done")} className={DASH_LINK}>
          <X aria-hidden />
          Hide this list
        </button>
      </div>
      {examples > 0 ? (
        <button type="button" onClick={() => setRemoving(true)} className={DASH_LINK}>
          <Eraser aria-hidden />
          Remove the examples
        </button>
      ) : null}
      <RemoveStartersDialog open={removing} onOpenChange={setRemoving} />
    </DashSection>
  );
}
