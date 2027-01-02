"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Camera, CloudSun, Flag, Link2, Plus, Square, SquareCheck, Tag, Train, type LucideIcon } from "lucide-react";

import { DrawnCheck } from "@/components/motion/DrawnCheck";
import { DashIcon } from "@/components/shell/DashIcon";
import { EntityTile } from "@/components/shell/EntityTile";
import { arcPath, RING } from "@/lib/dashboard/day-ring";
import { getApp } from "@/lib/shared/apps";
import { itemColor } from "@/lib/shared/item-colors";
import { EASE } from "@/lib/shared/motion";
import { cn } from "@/lib/shared/utils";
import { DEFAULT_MOODS } from "@/lib/tracker/moods";

/** A picture of an app at work, which moves in once `arrived`. The words beside it say what it shows. */
export type Picture = (props: { arrived: boolean }) => ReactNode;

/** Fades and rises in, later for a higher `order`. `pop` grows into place instead. */
export function Arrive({ arrived, order = 0, pop, className, children }: { arrived: boolean; order?: number; pop?: boolean; className?: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const away = pop ? { opacity: 0, scale: 0.4 } : { opacity: 0, y: 24 };
  return (
    <motion.div
      className={className}
      initial={reduce ? false : away}
      animate={arrived || reduce ? { opacity: 1, scale: 1, y: 0 } : away}
      transition={pop ? { type: "spring", stiffness: 260, damping: 16, delay: order * 0.12 } : { duration: 0.45, ease: EASE.standard, delay: order * 0.12 }}
    >
      {children}
    </motion.div>
  );
}

const Frame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div aria-hidden className={cn("pointer-events-none mx-auto flex w-full max-w-[340px] flex-col gap-2.5 text-left select-none", className)}>{children}</div>
);

const CARD = "rounded-[18px] border border-border bg-card";

function Example({ app, icon, title, text, strong }: { app: string; icon: LucideIcon; title: string; text: string; strong?: boolean }) {
  return (
    <div data-app={app} className={cn("flex items-center gap-3.5 p-3.5", CARD, strong && "border-transparent bg-app text-on-app")}>
      {strong ? <Plus className="mx-2 size-6 shrink-0" strokeWidth={2.4} /> : <EntityTile app={app} icon={icon} size={42} />}
      <span className="min-w-0">
        <span className="block truncate font-heading text-[17px] leading-snug font-semibold">{title}</span>
        <span className={cn("block truncate text-sm", !strong && "text-muted-foreground")}>{text}</span>
      </span>
    </div>
  );
}

const RING_HOURS = [
  { start: 0, end: 7, color: "indigo" },
  { start: 7, end: 9, color: "lime" },
  { start: 9, end: 13, color: "teal" },
  { start: 13, end: 14, color: "orange" },
  { start: 14, end: 18, color: "sky" },
  { start: 18, end: 21, color: "fuchsia" },
  { start: 21, end: 24, color: "amber" },
];

/** The day's ring filling hour by hour, round Dash's own icon. */
export const WelcomePicture: Picture = ({ arrived }) => {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="relative mx-auto size-[244px]">
      <svg viewBox={`0 0 ${RING.size} ${RING.size}`} className="size-full">
        <path d={arcPath({ start: 0, end: 24 })} fillRule="evenodd" className="fill-foreground/8" />
        {RING_HOURS.map(({ start, end, color }, at) => (
          <motion.path
            key={start}
            d={arcPath({ start, end })}
            fill={itemColor(color).hex}
            initial={reduce ? false : { opacity: 0, scale: 0.9 }}
            animate={arrived || reduce ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.4, ease: EASE.standard, delay: 0.25 + at * 0.11 }}
          />
        ))}
      </svg>
      <Arrive arrived={arrived} pop className="absolute inset-0 grid place-items-center text-app">
        <DashIcon className="size-[84px]" strokeWidth={1.8} />
      </Arrive>
    </div>
  );
};

/** Three tasks; the first ticks itself. */
export const TasksPicture: Picture = ({ arrived }) => {
  const reduce = useReducedMotion();
  const [ticked, setTicked] = useState(false);
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setTicked(true), reduce ? 0 : 1100);
    return () => clearTimeout(timer);
  }, [arrived, reduce]);

  return (
    <Frame>
      {[
        { title: "Water the plants", when: "Today, 18:00" },
        { title: "Book the train", when: "Tomorrow" },
        { title: "Renew the passport", when: "12 March" },
      ].map(({ title, when }, at) => {
        const on = at === 0 && ticked;
        return (
          <Arrive key={title} arrived={arrived} order={at}>
            <div data-app="tasks" className={cn("flex items-center gap-3.5 p-3.5", CARD)}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors duration-300", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-app/70")}>
                <DrawnCheck on={on} className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate font-heading text-[17px] leading-snug font-semibold line-through transition-[color,text-decoration-color] duration-300", on ? "text-foreground/60 decoration-current" : "decoration-transparent")}>{title}</span>
                <span className="block text-sm text-muted-foreground">{when}</span>
              </span>
            </div>
          </Arrive>
        );
      })}
    </Frame>
  );
};

const PAINTED = ["indigo", "indigo", "indigo", "lime", "teal", "teal", "teal", "teal", "orange", "teal", "teal", "fuchsia"];

/** A brush, hours filling under it, and the day's mood. */
export const TrackerPicture: Picture = ({ arrived }) => {
  const reduce = useReducedMotion();
  return (
    <Frame>
      <div className="flex justify-center gap-2">
        {[["Sleep", "indigo"], ["Work", "teal"], ["Exercise", "lime"]].map(([name, color], at) => (
          <Arrive key={name} arrived={arrived} order={at}>
            <span className={cn("flex h-9 items-center gap-2 rounded-full bg-card px-3.5 text-sm font-medium", name === "Work" && "ring-2 ring-foreground")}>
              <span className="size-2.5 rounded-full" style={{ backgroundColor: itemColor(color).hex }} />
              {name}
            </span>
          </Arrive>
        ))}
      </div>
      <Arrive arrived={arrived} order={2}>
        <div className={cn("grid grid-cols-6 gap-1.5 p-3.5", CARD)}>
          {PAINTED.map((color, at) => (
            <span key={at} className="hatch h-10 overflow-hidden rounded-[9px] bg-muted/40">
              <motion.span
                className="block size-full origin-left rounded-[9px]"
                style={{ backgroundColor: itemColor(color).hex }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: arrived || reduce ? 1 : 0 }}
                transition={{ duration: 0.16, ease: "linear", delay: 0.6 + at * 0.1 }}
              />
            </span>
          ))}
        </div>
      </Arrive>
      <div className="mt-1 flex justify-center gap-2.5">
        {DEFAULT_MOODS.map(({ label, color }, at) => (
          <Arrive key={label} arrived={arrived} order={4 + at} pop>
            <span
              className={cn("grid size-[38px] place-items-center rounded-full border-[1.5px]", label === "Good" ? "border-transparent" : "border-foreground/20")}
              style={label === "Good" ? { backgroundColor: itemColor(color).hex } : undefined}
            >
              {label === "Good" ? null : <span className="size-[15px] rounded-full" style={{ backgroundColor: itemColor(color).hex }} />}
            </span>
          </Arrive>
        ))}
      </div>
    </Frame>
  );
};

/** A note being written, ending in a link to another app's item. */
export const NotesPicture: Picture = ({ arrived }) => (
  <Frame>
    <Arrive arrived={arrived}>
      <div data-app="notes" className={cn("flex flex-col gap-3 p-5", CARD)}>
        <span className="flex items-center gap-2.5 font-heading text-[23px] leading-tight font-bold">
          <CloudSun className="size-6 text-app" />
          Weekend away<span className="-ml-2.5 text-app">.</span>
        </span>
        {[{ done: true, text: "Find a place to stay" }, { done: false, text: "Pack the camera" }].map(({ done, text }, at) => (
          <Arrive key={text} arrived={arrived} order={3 + at * 2} className="flex items-center gap-2.5 text-base">
            {done ? <SquareCheck className="size-5 text-app" /> : <Square className="size-5 text-muted-foreground" />}
            <span className={cn(done && "text-muted-foreground line-through")}>{text}</span>
          </Arrive>
        ))}
        <Arrive arrived={arrived} order={7} className="flex items-center gap-2 text-base">
          Leaving with
          <span data-app="tasks" className="inline-flex items-center gap-1.5 rounded-full bg-app/15 px-2.5 py-0.5 text-[15px] font-medium text-app">
            <Train className="size-4" />
            Book the train
          </span>
        </Arrive>
      </div>
    </Arrive>
  </Frame>
);

/** One link and one line, kept. */
export const KeepPicture: Picture = ({ arrived }) => (
  <Frame>
    <Arrive arrived={arrived}>
      <Example app="bookmarks" icon={Camera} title="Photos of the night sky" text="7 min read, saved offline" />
    </Arrive>
    <Arrive arrived={arrived} order={2}>
      {/* Plain like the card above: two apps' colors at once were too much. */}
      <div className={cn("relative overflow-hidden px-5 pt-4 pb-3.5", CARD)}>
        <span className="absolute top-1 right-4 font-heading text-[84px] leading-none font-bold text-app/30">“</span>
        <p className="relative font-heading text-[19px] leading-snug font-semibold">Measure twice, cut once.</p>
        <p className="mt-2 font-serif text-[15px] text-muted-foreground italic">Carpenters’ saying</p>
      </div>
    </Arrive>
  </Frame>
);

const MONTHS = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0];

/** An event's card: its last year, and when it is next due. */
export const EventsPicture: Picture = ({ arrived }) => {
  const reduce = useReducedMotion();
  const Icon = getApp("events").icon;
  return (
    <Frame>
      <Arrive arrived={arrived}>
        <div data-app="events" className={cn("p-4", CARD)}>
          <div className="flex items-center gap-3">
            <EntityTile app="events" icon={Icon} size={42} />
            <span className="min-w-0 flex-1">
              <span className="block font-heading text-[19px] leading-snug font-semibold">Water filter</span>
              <span className="block text-sm text-muted-foreground">Last 2 months ago</span>
            </span>
          </div>
          <div className="mt-4 flex gap-1">
            {MONTHS.map((on, at) => (
              <span key={at} className="h-3.5 flex-1 overflow-hidden rounded-[5px] bg-muted">
                <motion.span
                  className={cn("block size-full", on ? "bg-app" : undefined)}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: arrived || reduce ? 1 : 0 }}
                  transition={{ duration: 0.25, delay: 0.5 + at * 0.06 }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3.5 flex items-center justify-between text-sm text-muted-foreground">
            About every 3 months
            <Arrive arrived={arrived} order={10} pop>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">In 3 weeks</span>
            </Arrive>
          </div>
        </div>
      </Arrive>
    </Frame>
  );
};

/** A day's page: its mood and journal, a highlight, and the year before. */
export const DayPicture: Picture = ({ arrived }) => (
  <Frame>
    <Arrive arrived={arrived}>
      <div data-app="day" className={cn("flex flex-col gap-3 p-5", CARD)}>
        <span className="flex items-center justify-between font-heading text-[21px] leading-tight font-bold">
          Saturday, 9 May
          <Arrive arrived={arrived} order={2} pop>
            <span className="block size-7 rounded-full" style={{ backgroundColor: itemColor("emerald").hex }} />
          </Arrive>
        </span>
        <Arrive arrived={arrived} order={3} className="font-serif text-[17px] leading-snug text-foreground/80">
          Slept in. Long walk, then pancakes for dinner.
        </Arrive>
        <Arrive arrived={arrived} order={5} className="flex">
          <span data-app="year" className="inline-flex items-center gap-2 rounded-full bg-app/15 px-3 py-1 text-[15px] font-semibold text-app">
            <Flag className="size-4" />
            First swim of the year
          </span>
        </Arrive>
        <Arrive arrived={arrived} order={7} className="border-t border-border pt-3 text-sm text-muted-foreground">
          A year ago: planted the tomatoes
        </Arrive>
      </div>
    </Arrive>
  </Frame>
);

const LINKED = [
  { app: "tasks", x: 52, y: 44 },
  { app: "notes", x: 268, y: 36 },
  { app: "bookmarks", x: 36, y: 168 },
  { app: "events", x: 286, y: 160 },
  { app: "quotes", x: 164, y: 204 },
];

/** One tag in the middle, and a line drawn to each thing that has it. */
export const ConnectedPicture: Picture = ({ arrived }) => {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none relative mx-auto h-[232px] w-[320px] select-none">
      <svg viewBox="0 0 320 232" className="absolute inset-0 size-full">
        {LINKED.map(({ app, x, y }, at) => (
          <motion.line
            key={app}
            x1={160} y1={108} x2={x} y2={y}
            className="stroke-foreground/25"
            strokeWidth={2}
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: arrived || reduce ? 1 : 0 }}
            transition={{ duration: 0.35, ease: EASE.standard, delay: 0.3 + at * 0.14 }}
          />
        ))}
      </svg>
      {LINKED.map(({ app, x, y }, at) => {
        const Icon = getApp(app).icon;
        return (
          <div key={app} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}>
            <Arrive arrived={arrived} order={4.5 + at * 1.2} pop>
              <span data-app={app} className="grid size-[52px] place-items-center rounded-full border-2 border-app bg-card text-app">
                <Icon className="size-6" />
              </span>
            </Arrive>
          </div>
        );
      })}
      <div className="absolute top-[108px] left-1/2 -translate-x-1/2 -translate-y-1/2">
        <Arrive arrived={arrived} pop>
          <span className="flex items-center gap-2 rounded-full bg-app px-4 py-2 font-heading text-[17px] font-bold text-on-app">
            <Tag className="size-4" />
            Garden
          </span>
        </Arrive>
      </div>
    </div>
  );
};

/** What is typed into Capture, and the apps it goes to. */
export const EverywherePicture: Picture = ({ arrived }) => (
  <Frame>
    <Arrive arrived={arrived}>
      <Example app="home" icon={Plus} title="Capture" text="Paste a link or type anything" strong />
    </Arrive>
    <Arrive arrived={arrived} order={3}>
      <Example app="bookmarks" icon={Link2} title="trails.example" text="A link becomes a bookmark" />
    </Arrive>
    <Arrive arrived={arrived} order={5}>
      <Example app="quotes" icon={getApp("quotes").icon} title="Measure twice, cut once." text="A line becomes a quote" />
    </Arrive>
  </Frame>
);
