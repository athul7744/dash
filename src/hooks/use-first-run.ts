"use client";

import { useEffect, useState } from "react";
import { useStatus } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { FIRST_RUN_KEY, MAYBE_NEW_ATTRIBUTE } from "@/lib/shared/first-run";

const STAGES = [{ value: "new" }, { value: "starting" }, { value: "done" }] as const;

/** How far this device is: not welcomed yet, trying Dash out (the Get started list shows), or past both. */
export const useFirstRunStage = () => useStoredChoice<(typeof STAGES)[number]["value"]>(FIRST_RUN_KEY, STAGES, "new");

/** `asked` tells its answer from the one below, which the query can still hold while this one runs. */
const IN_USE_SQL = `SELECT 1 AS asked, EXISTS (SELECT 1 FROM tasks) OR EXISTS (SELECT 1 FROM pages)
  OR EXISTS (SELECT 1 FROM activity_types) OR EXISTS (SELECT 1 FROM moods) OR EXISTS (SELECT 1 FROM tags) AS used`;
/** For when there is nothing to ask: reads no table, so no write runs it again. */
const UNASKED_SQL = "SELECT 0 AS asked, 0 AS used";

/** How long a new device waits for its first sync before it shows the dashboard anyway: it may have no connection. */
const SYNC_WAIT_MS = 8000;

/**
 * What the home screen opens on. Only someone with nothing in Dash is welcomed, so an
 * update and a second device both go straight to the dashboard. An empty database says
 * nothing before the first sync, so it is asked only after, and the loader stays till then.
 */
export function useFirstRun(): "asking" | "welcome" | "dashboard" {
  const [stage, setStage] = useFirstRunStage();
  const isNew = stage === "new";
  const { hasSynced } = useStatus();
  const { data } = useCachedQuery<{ asked: number; used: number }>(isNew && hasSynced ? IN_USE_SQL : UNASKED_SQL);
  const answer = isNew && data[0]?.asked ? data[0] : null;
  // Once it shows it stays: something saved by a share meanwhile doesn't end it.
  const [welcoming, setWelcoming] = useState(false);
  if (answer && !answer.used && !welcoming) setWelcoming(true);

  useEffect(() => {
    if (answer?.used && !welcoming) setStage("done");
  }, [answer?.used, welcoming, setStage]);

  const waiting = isNew && !hasSynced;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaited(true), SYNC_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  // From here on Dash's own outline is the right one to load with.
  useEffect(() => {
    if (!isNew) document.body.removeAttribute(MAYBE_NEW_ATTRIBUTE);
  }, [isNew]);

  if (!isNew) return "dashboard";
  if (welcoming) return "welcome";
  return answer?.used || waited ? "dashboard" : "asking";
}
