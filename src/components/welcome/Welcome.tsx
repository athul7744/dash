"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { useTheme } from "next-themes";
import { motion, useReducedMotion } from "motion/react";

import { EntityTile } from "@/components/shell/EntityTile";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { useFirstRunStage } from "@/hooks/use-first-run";
import { useSwipe } from "@/hooks/use-swipe";
import { getApp } from "@/lib/shared/apps";
import { logger } from "@/lib/shared/logger";
import { EASE } from "@/lib/shared/motion";
import { STARTERS_DECLINED_KEY } from "@/lib/shared/starter-id";
import { addExamples } from "@/lib/shared/starter-set";
import { cn } from "@/lib/shared/utils";
import { DEFAULT_ACTIVITIES, getActivityDotClass } from "@/lib/tracker/activities";
import { DEFAULT_MOODS } from "@/lib/tracker/moods";
import { addStarters } from "@/lib/tracker/starters";

import { Arrive, ConnectedPicture, DayPicture, EventsPicture, EverywherePicture, KeepPicture, NotesPicture, TasksPicture, TrackerPicture, WelcomePicture, type Picture } from "./Pictures";

/** The tour: one page an app, in its color, saying what it is for and how things get into it. */
const TOUR: { app: string; title: string; body: string; picture: Picture }[] = [
  {
    app: "home",
    title: "Hi, welcome to Dash",
    body: "Your tasks, your time and everything worth keeping, in one place. It works offline too.",
    picture: WelcomePicture,
  },
  {
    app: "tasks",
    title: "Know what to do next",
    body: "Press New task and give it a date. What is due today also shows on Dash.",
    picture: TasksPicture,
  },
  { app: "tracker", title: "See where your hours go", body: "Pick an activity and drag across the hours. Tap a dot to say how the day felt.", picture: TrackerPicture },
  { app: "day", title: "Every day has a page", body: "It holds your journal, your hours and all you did. Flag a day worth remembering, and Year keeps it for you.", picture: DayPicture },
  { app: "notes", title: "Write it down, link it up", body: "Type\u00a0/ for checklists, tables and pictures. Type\u00a0[[ to link a task, a day or another note.", picture: NotesPicture },
  {
    app: "bookmarks",
    title: "Keep what is worth keeping",
    body: "Save links to read later and lines to remember. One of each comes back each day.",
    picture: KeepPicture,
  },
  { app: "events", title: "Remember the last time", body: "Press Log when something happens. Dash works out how often it does, and when it is due again.", picture: EventsPicture },
  { app: "graph", title: "See how it all connects", body: "Put one tag on a task, a note and a bookmark, then open it to see them together. Graph draws every link you make.", picture: ConnectedPicture },
  { app: "home", title: "Not sure where it goes?", body: "Press + and type. Dash suggests the right place, and search finds it again by any word in it.", picture: EverywherePicture },
];
const STARTERS = TOUR.length;
const LOOK = STARTERS + 1;

/** The first launch: a look around, the starter set, then light or dark. Nothing is asked for that can wait. */
export function Welcome() {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const [, setStage] = useFirstRunStage();
  const [{ step, from }, setPlace] = useState({ step: 0, from: 1 });
  const [wantsStarters, setWantsStarters] = useState(false);
  const isTour = step < TOUR.length;
  const title = useRef<HTMLHeadingElement>(null);

  const go = (to: number) => {
    if (to < 0 || to > LOOK || to === step) return;
    setPlace({ step: to, from: to > step ? 1 : -1 });
    // A screen reader goes on from the new page's title.
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  };
  const swipe = useSwipe((by) => {
    // The starter set is a question, so a swipe doesn't answer it.
    if (by < 0 || isTour) go(step + by);
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" || event.key === "ArrowLeft") go(step - 1);
    else if (event.key === "ArrowRight" && isTour) go(step + 1);
  };

  const pickStarters = (wanted: boolean) => {
    setWantsStarters(wanted);
    go(LOOK);
  };

  const finish = () => {
    setStage("starting");
    if (!wantsStarters) return window.localStorage.setItem(STARTERS_DECLINED_KEY, "1");
    addStarters().then(addExamples).catch((error) => {
      logger.error("Adding starters failed:", error);
      toast({ kind: "failed", message: "Couldn't add the starter set. Settings has it." });
    });
  };

  const page = isTour ? TOUR[step] : null;
  const Shown = page?.picture;

  return (
    <div
      data-app={page?.app ?? (step === STARTERS ? "tracker" : "home")}
      onKeyDown={onKeyDown}
      className="absolute inset-0 flex flex-col overflow-hidden bg-app-tint pt-[env(safe-area-inset-top,0px)] pb-[calc(env(safe-area-inset-bottom,0px)+12px)] transition-colors duration-500"
    >
      <div {...swipe} className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto">
        <motion.div
          key={step}
          initial={reduce ? false : { opacity: 0, x: from * 48 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: EASE.standard }}
          className="mx-auto flex min-h-full max-w-[480px] flex-col items-center justify-center px-7 py-6 text-center"
        >
          <div className="w-full">
            {Shown ? <Shown arrived /> : step === STARTERS ? <StarterPicture /> : <LookPicker />}
          </div>
          <h1 ref={title} tabIndex={-1} className="mt-10 font-heading text-[29px] leading-[1.12] font-bold tracking-tight text-balance outline-none">
            {page?.title ?? (step === STARTERS ? "Start with a ready-made set?" : "Pick your look")}
          </h1>
          <p className="mt-3 max-w-[25rem] text-[17px] leading-relaxed text-balance text-foreground/75">
            {page?.body ??
              (step === STARTERS
                ? "Activities for your hours, moods for your days, and an example in each app to play with. Settings can remove it all at once."
                : "You can change this any time in Settings.")}
          </p>
        </motion.div>
      </div>

      <div className="mx-auto w-full max-w-[424px] px-7">
        {/* These keep their places on every page, so the button never moves. */}
        <div role="img" aria-label={isTour ? `Page ${step + 1} of ${TOUR.length}` : undefined} aria-hidden={!isTour} className={cn("flex justify-center gap-2 py-4", !isTour && "invisible")}>
          {TOUR.map((_, at) => (
            <span key={at} className={cn("h-2 rounded-full transition-[width,background-color] duration-300", at === step ? "w-6 bg-app" : "w-2 bg-foreground/20")} />
          ))}
        </div>
        {step === STARTERS ? (
          <Actions main="Add this set" onMain={() => pickStarters(true)} other="Start empty" onOther={() => pickStarters(false)} />
        ) : step === LOOK ? (
          <Actions main="Open Dash" onMain={finish} />
        ) : (
          <Actions main={step === 0 ? "Show me around" : step === TOUR.length - 1 ? "Get started" : "Next"} onMain={() => go(step + 1)} other={step < TOUR.length - 1 ? "Skip the tour" : undefined} onOther={() => go(STARTERS)} />
        )}
      </div>
    </div>
  );
}

function Actions({ main, onMain, other, onOther }: { main: string; onMain: () => void; other?: string; onOther?: () => void }) {
  return (
    <>
      <Button onClick={onMain} className="h-[52px] w-full font-heading text-[17px] max-sm:h-[52px] max-sm:text-[17px]">{main}</Button>
      <Button variant="ghost" onClick={onOther} disabled={!other} className={cn("mt-1 w-full text-app hover:bg-app/10 hover:text-app dark:hover:bg-app/10", !other && "invisible")}>{other ?? "Skip"}</Button>
    </>
  );
}

function StarterPicture() {
  const groups = [
    { label: "Activities", items: DEFAULT_ACTIVITIES.map(({ name, color }) => ({ name, color: color as string })) },
    { label: "Moods", items: DEFAULT_MOODS.map(({ label, color }) => ({ name: label, color })) },
  ];
  const examples = ["tasks", "notes", "quotes", "bookmarks", "events"].map(getApp);
  return (
    <div className="mx-auto flex max-w-[340px] flex-col gap-5">
      {groups.map(({ label, items }, group) => (
        <ul key={label} aria-label={label} className="flex flex-wrap justify-center gap-2">
          {items.map(({ name, color }, at) => (
            <li key={name}>
              <Arrive arrived order={group * 5 + at} pop>
                <span className="flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-[15px] font-medium">
                  <span className={cn("size-3 rounded-full", getActivityDotClass(color))} aria-hidden />
                  {name}
                </span>
              </Arrive>
            </li>
          ))}
        </ul>
      ))}
      <ul aria-label="Examples in" className="flex justify-center gap-2.5">
        {examples.map(({ id, name, icon }, at) => (
          <li key={id} aria-label={name}>
            <Arrive arrived order={10 + at} pop>
              <EntityTile app={id} icon={icon} size={44} />
            </Arrive>
          </li>
        ))}
      </ul>
    </div>
  );
}

const LOOKS = [
  { value: "light", label: "Light", halves: ["light"] },
  { value: "dark", label: "Dark", halves: ["dark"] },
  { value: "system", label: "System", halves: ["light", "dark"] },
] as const;

/** A small Dash in each look; the device's own setting shows both. */
function LookPicker() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="group" aria-label="Theme" className="mx-auto flex max-w-[360px] gap-3">
      {LOOKS.map(({ value, label, halves }, at) => {
        const active = theme === value;
        return (
          <Arrive key={value} arrived order={at} className="min-w-0 flex-1 basis-0">
            <button type="button" aria-pressed={active} onClick={() => setTheme(value)} className="group w-full rounded-[22px] p-1 outline-none transition-[scale] active:scale-96 focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("flex h-[168px] overflow-hidden rounded-[18px] ring-1 ring-foreground/20 transition-shadow", active && "ring-3 ring-app")}>
                {halves.map((half) => (
                  <span key={half} className={cn("flex flex-1 flex-col items-center gap-2 overflow-hidden px-2 pt-6", half === "dark" ? "bg-[#050506]" : "bg-[#fafafa]")}>
                    <span className="mb-2 aspect-square w-full max-w-12 shrink-0 rounded-full border-[6px] border-[#2dd4bf] border-r-[#818cf8] border-b-[#fbbf24]" />
                    {["#7ea2ff", "#fbab2c", "#fb7185"].map((color) => (
                      <span key={color} className={cn("flex h-5 w-full max-w-16 items-center rounded-[6px] px-1.5", half === "dark" ? "bg-[#1b1b20]" : "bg-[#ececf0]")}>
                        <span className="h-1.5 w-3/5 rounded-full" style={{ backgroundColor: color }} />
                      </span>
                    ))}
                  </span>
                ))}
              </span>
              <span className={cn("mt-2.5 block font-heading text-base font-semibold", active ? "text-app" : "text-foreground/80")}>{label}</span>
            </button>
          </Arrive>
        );
      })}
    </div>
  );
}
