"use client";

import { useCommandPalette } from "@/components/command/CommandPaletteProvider";
import { DashboardBookmarks } from "@/components/dashboard/DashboardBookmarks";
import { DashboardHero } from "@/components/dashboard/DashboardHero";
import { DashboardJournal } from "@/components/dashboard/DashboardJournal";
import { DashboardQuote } from "@/components/dashboard/DashboardQuote";
import { DashFrame } from "@/components/dashboard/DashFrame";
import { TodayTasks } from "@/components/dashboard/TodayTasks";
import { TodayTracking } from "@/components/dashboard/TodayTracking";
import { useEventMaterializer } from "@/hooks/use-events";
import { useTodayHours } from "@/hooks/use-today-hours";

export default function Home() {
  const openSearch = useCommandPalette();
  const today = useTodayHours();

  // Turn any due scheduled events into tasks when the dashboard opens (no server cron).
  useEventMaterializer();

  return (
    <DashFrame hero={<DashboardHero today={today} onOpenSearch={openSearch} />}>
      <DashboardQuote />
      <DashboardBookmarks />
      <TodayTasks />
      <TodayTracking today={today} />
      <DashboardJournal />
    </DashFrame>
  );
}
