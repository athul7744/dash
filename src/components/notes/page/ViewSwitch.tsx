"use client";

import { LayoutGrid, Rows3, Waypoints, type LucideIcon } from "lucide-react";

import { ViewSwitch as Switch } from "@/components/shell/ViewSwitch";
import { useNotesOverviewView } from "@/hooks/use-notes-overview-view";
import { OVERVIEW_VIEWS, type OverviewView } from "@/lib/notes/overview-view";

const VIEW_ICONS: Record<OverviewView, LucideIcon> = {
  rows: Rows3,
  gallery: LayoutGrid,
  spine: Waypoints,
};

const OPTIONS = OVERVIEW_VIEWS.map((view) => ({ ...view, icon: VIEW_ICONS[view.value] }));

/** The notes list's three layouts. */
export function ViewSwitch() {
  const { view, setView } = useNotesOverviewView();
  return <Switch label="Overview layout" options={OPTIONS} value={view} onChange={setView} />;
}
