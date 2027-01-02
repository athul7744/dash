"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useStatus } from "@powersync/react";

import { useCachedQuery } from "@/hooks/use-cached-query";
import { useStoredChoice } from "@/hooks/use-stored-choice";

const STAGES = [{ value: "new" }, { value: "starting" }, { value: "done" }] as const;

/** How far this device is: not welcomed yet, trying Dash out (the Get started list shows), or past both. */
export const useFirstRunStage = () => useStoredChoice<(typeof STAGES)[number]["value"]>("first-run", STAGES, "new");

const never = () => () => {};
/** For the cold start, before the database can say: nothing was ever settled here. The server draws for everyone else. */
export const useMaybeFirstRun = () => useSyncExternalStore(never, () => localStorage.getItem("first-run") === null, () => false);

/** `asked` tells its answer from the one below, which the query can still hold while this one runs. */
const IN_USE_SQL = `SELECT 1 AS asked, EXISTS (SELECT 1 FROM tasks) OR EXISTS (SELECT 1 FROM pages)
  OR EXISTS (SELECT 1 FROM activity_types) OR EXISTS (SELECT 1 FROM moods) OR EXISTS (SELECT 1 FROM tags) AS used`;
/** For when there is nothing to ask: reads no table, so no write runs it again. */
const UNASKED_SQL = "SELECT 0 AS asked, 0 AS used";

/**
 * What the home screen opens on. Only someone with nothing in Dash is welcomed, so an
 * update and a second device both go straight to the dashboard. An empty database says
 * nothing before the first sync, so it is asked only after, and the dashboard shows till then.
 */
export function useFirstRun(): "welcome" | "dashboard" {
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

  return isNew && welcoming ? "welcome" : "dashboard";
}
