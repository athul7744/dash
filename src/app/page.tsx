"use client";

import { useCapture } from "@/components/capture/CaptureProvider";
import { useCommandPalette } from "@/components/command/CommandPaletteProvider";
import { DashboardBookmarks } from "@/components/dashboard/DashboardBookmarks";
import { DashboardHero } from "@/components/dashboard/DashboardHero";
import { DashboardJournal } from "@/components/dashboard/DashboardJournal";
import { DashboardQuote } from "@/components/dashboard/DashboardQuote";
import { GetStarted } from "@/components/dashboard/GetStarted";
import { DashFrame } from "@/components/dashboard/DashFrame";
import { TodayTasks } from "@/components/dashboard/TodayTasks";
import { TodayTracking } from "@/components/dashboard/TodayTracking";
import { BrandLoader } from "@/components/skeletons/BrandLoader";
import { Welcome } from "@/components/welcome/Welcome";
import { useFirstRun } from "@/hooks/use-first-run";
import { useEventMaterializer } from "@/hooks/use-events";
import { useNewItemParam } from "@/hooks/use-new-item-param";
import { useTodayHours } from "@/hooks/use-today-hours";

export default function Home() {
  const shown = useFirstRun();
  if (shown === "asking") return <BrandLoader isStill />;
  return shown === "welcome" ? <Welcome /> : <Dashboard />;
}

function Dashboard() {
  const openSearch = useCommandPalette();
  const today = useTodayHours();
  useNewItemParam(useCapture(), true);

  // Turn any due scheduled events into tasks when the dashboard opens (no server cron).
  useEventMaterializer();

  return (
    <DashFrame hero={<DashboardHero today={today} onOpenSearch={openSearch} />}>
      <GetStarted />
      <DashboardQuote />
      <DashboardBookmarks />
      <TodayTasks />
      <TodayTracking today={today} />
      <DashboardJournal />
    </DashFrame>
  );
}
