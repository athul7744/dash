"use client";

import { useMemo } from "react";
import { useStatus } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { missingStarters } from "@/lib/tracker/starters";

/**
 * Which ready-made activities and moods aren't here. `ready` is false until the
 * tables can be trusted: before a first sync they are empty for an account that
 * has its own, and adding starters then would clash with them.
 */
export function useStarters() {
  const { hasSynced } = useStatus();
  const activities = useCachedQuery<{ name: string | null }>("SELECT name FROM activity_types");
  const moods = useCachedQuery<{ value: number | null }>("SELECT value FROM moods");
  const missing = useMemo(() => missingStarters(activities.data ?? [], moods.data ?? []), [activities.data, moods.data]);
  return {
    ready: Boolean(hasSynced) && !activities.isLoading && !moods.isLoading,
    hasActivities: (activities.data ?? []).length > 0,
    hasMoods: (moods.data ?? []).length > 0,
    missing,
  };
}
