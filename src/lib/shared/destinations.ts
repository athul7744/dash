import { BookOpen, CalendarDays, Flag, Network, Tags, Trash2 } from "lucide-react";

import { DashIcon } from "@/components/shell/DashIcon";
import { type AppConfig } from "@/lib/shared/apps";

/**
 * The cross-app destinations: a day, the year, the tags, the graph, the trash, the guide.
 *
 * None is an app — none owns a store, and none belongs in the switcher's app
 * list — but each needs the identity an app has, because the same shell renders
 * them: a header, a FAB bar, a tab title and a favicon. They live together here
 * rather than inline in their routes so a route and its loading skeleton wear
 * the same face, and so the set is visible in one place.
 *
 * Each one's accent is its `data-app` in `globals.css`, with a matching
 * `public/icon-<id>.svg` (home uses `public/icon.svg`); keep the two in step.
 */

/** Dash itself. First in the app bar, but not in `APPS`: it owns no items. */
export const homeApp: AppConfig = {
  id: "home",
  name: "Dash",
  description: "Today at a glance: your hours, tasks, journal and one thing to revisit",
  href: "/",
  icon: DashIcon,
};

export const dayApp: AppConfig = {
  id: "day",
  name: "Day",
  description: "Everything one day holds, across every app",
  href: "/day",
  icon: CalendarDays,
};

export const yearApp: AppConfig = {
  id: "year",
  name: "Year",
  description: "The highlights of every year, and the days behind them",
  href: "/year",
  icon: Flag,
};

export const graphApp: AppConfig = {
  id: "graph",
  name: "Graph",
  description: "Every linked item in the vault, as one map",
  href: "/graph",
  icon: Network,
};

export const tagsApp: AppConfig = {
  id: "tags",
  name: "Tags",
  description: "Every tag, and everything that carries it",
  href: "/tags",
  icon: Tags,
};

export const trashApp: AppConfig = {
  id: "trash",
  name: "Trash",
  description: "Restore or permanently delete removed items",
  href: "/trash",
  icon: Trash2,
};

export const guideApp: AppConfig = {
  id: "guide",
  name: "How Dash works",
  description: "What each app is for, and how to put things in it",
  href: "/guide",
  icon: BookOpen,
};
