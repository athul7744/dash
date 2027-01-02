"use client";

import { useRef } from "react";
import Link from "next/link";
import { useInView } from "motion/react";
import { ArrowRight } from "lucide-react";

import { AppHeader } from "@/components/AppHeader";
import { BackLink } from "@/components/shell/BackLink";
import { EntityTile } from "@/components/shell/EntityTile";
import { ConnectedPicture, DayPicture, EventsPicture, EverywherePicture, KeepPicture, NotesPicture, TasksPicture, TrackerPicture, type Picture } from "@/components/welcome/Pictures";
import { APPS, type AppConfig } from "@/lib/shared/apps";
import { dayApp, graphApp, guideApp, homeApp, tagsApp, trashApp } from "@/lib/shared/destinations";
import { GUIDE } from "@/lib/shared/guide";
import { still } from "@/lib/shared/motion";

const PLACES: Record<string, AppConfig> = Object.fromEntries([homeApp, ...APPS, dayApp, tagsApp, graphApp, trashApp].map((place) => [place.id, place]));
const PICTURES: Record<string, Picture> = { home: EverywherePicture, tasks: TasksPicture, tracker: TrackerPicture, notes: NotesPicture, bookmarks: KeepPicture, events: EventsPicture, day: DayPicture, tags: ConnectedPicture };

/** What each app is for, how things get into it, and what it works with. */
export default function GuidePage() {
  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      <AppHeader app={guideApp} back="/" />
      <div className="skeleton-settle-in min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(var(--app-bar-top)+2.5rem)] sm:pb-16">
        <div className="mx-auto max-w-4xl px-[var(--app-gutter-x)] pt-3 sm:pt-6">
          <BackLink to="/" />
          <p className="mt-1 max-w-xl font-serif text-[19px] leading-snug text-muted-foreground sm:mt-4">
            What each part is for, how to put things in it, and what it works with.
          </p>
          <nav aria-label="On this page" className="mt-5 flex flex-wrap gap-2">
            {GUIDE.map(({ id, title }) => {
              const Icon = PLACES[id].icon;
              return (
                // Not a `#` link: each would be a step for Back to go through.
                <button
                  key={id}
                  type="button"
                  data-app={id}
                  onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: still() ? "auto" : "smooth" })}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-app-tint px-4 font-heading text-[15px] font-semibold outline-none transition-[scale] active:scale-95 focus-visible:ring-2 focus-visible:ring-ring sm:h-9"
                >
                  <Icon className="size-4 text-app" aria-hidden />
                  {title}
                </button>
              );
            })}
          </nav>
          <div className="mt-7 flex flex-col gap-5">
            {GUIDE.map((section) => <Section key={section.id} {...section} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, about, tips }: (typeof GUIDE)[number]) {
  const ref = useRef<HTMLDivElement>(null);
  const arrived = useInView(ref, { once: true, amount: 0.4 });
  const place = PLACES[id];
  const Shown = PICTURES[id];
  return (
    <section id={id} data-app={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 overflow-hidden rounded-[24px] border border-border bg-card">
      {Shown ? (
        <div ref={ref} className="bg-app-tint px-5 py-8">
          <Shown arrived={arrived} />
        </div>
      ) : null}
      <div className="p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <EntityTile app={id} icon={place.icon} size={38} />
          <h2 id={`${id}-title`} className="font-heading text-[23px] leading-tight font-bold">{title}</h2>
          <Link href={place.href} aria-label={`Open ${title}`} className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-app outline-none hover:bg-app/10 focus-visible:ring-2 focus-visible:ring-ring sm:h-9">
            Open
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <p className="mt-3 font-serif text-[18px] leading-snug text-muted-foreground">{about}</p>
        <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {tips.map(({ name, text }) => (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd className="mt-0.5 text-[15px] leading-relaxed text-foreground/75">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
