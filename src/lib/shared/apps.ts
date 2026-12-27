import { ListTodo, Clock, FileText, Quote, Bookmark, CalendarClock, type LucideIcon } from "lucide-react";

export interface AppConfig {
  id: string;
  name: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

export const APPS: AppConfig[] = [
  {
    id: "tasks",
    name: "Tasks",
    description: "Manage todos with subtasks, tags, and priorities",
    href: "/tasks",
    icon: ListTodo,
  },
  {
    id: "tracker",
    name: "Tracker",
    description: "Log time blocks on a 24-hour paint grid",
    href: "/tracker/week",
    icon: Clock,
  },
  {
    id: "notes",
    name: "Notes",
    description: "Capture linked notes in a local-first outliner",
    href: "/notes",
    icon: FileText,
  },
  {
    id: "quotes",
    name: "Quotes",
    description: "Collect quotes and resurface one each day",
    href: "/quotes",
    icon: Quote,
  },
  {
    id: "bookmarks",
    name: "Bookmarks",
    description: "Save links and resurface one to revisit",
    href: "/bookmarks",
    icon: Bookmark,
  },
  {
    id: "events",
    name: "Events",
    description: "Track recurring things: when they happened, how often, and what's due",
    href: "/events",
    icon: CalendarClock,
  },
];

export function getApp(id: string): AppConfig {
  return APPS.find((a) => a.id === id) ?? APPS[0];
}