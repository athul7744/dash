import { addDays, startOfDay, subDays } from "date-fns";

import { createBookmark } from "@/lib/bookmarks/bookmarks";
import { createEvent, logOccurrence } from "@/lib/events/events";
import { createNoteBlocks, createUniqueNotePage } from "@/lib/notes/notes";
import { db } from "@/lib/powersync/db";
import { createQuote } from "@/lib/quotes/quotes";
import { ANDROID_REPO_URL, DASH_REPO_URL } from "@/lib/shared/links";
import { getNextRank } from "@/lib/shared/ranked-order";
import { isStarterSql, starterId, STARTERS_DECLINED_KEY } from "@/lib/shared/starter-id";
import { starterNote, type StarterLine } from "@/lib/shared/starter-note";
import { purgeEntities, type TrashKind } from "@/lib/shared/trash";
import type { JsonValue } from "@/lib/shared/types";
import { setEntityTags } from "@/lib/tags/entity-tags";
import { deleteTag } from "@/lib/tags/manage-tags";
import { createTag } from "@/lib/tasks/tags";
import { createTask } from "@/lib/tasks/create-task";

const TAG_NAME = "Example";

const EXAMPLE_ITEMS_SQL = `SELECT 'task' AS kind, id FROM tasks WHERE ${isStarterSql()} AND parent_id IS NULL
  UNION ALL SELECT 'note', id FROM pages WHERE ${isStarterSql()}
  UNION ALL SELECT type, id FROM blocks WHERE ${isStarterSql()} AND type IN ('bookmark', 'quote', 'event')`;

/** An activity with hours, or the moods once a day is rated, are part of the person's own record by then. */
const UNUSED_ACTIVITIES = `FROM activity_types WHERE ${isStarterSql()} AND NOT EXISTS (SELECT 1 FROM time_logs WHERE activity_name = activity_types.name)`;
const UNUSED_MOODS = `FROM moods WHERE ${isStarterSql()} AND NOT EXISTS (SELECT 1 FROM daily_ratings)`;

/** How many example items there are, and how many things removing the set would take. */
export const STARTER_SET_SQL = `SELECT examples, examples
  + (SELECT COUNT(*) ${UNUSED_ACTIVITIES}) + (SELECT COUNT(*) ${UNUSED_MOODS}) + (SELECT COUNT(*) FROM tags WHERE ${isStarterSql()}) AS removable
  FROM (SELECT COUNT(*) AS examples FROM (${EXAMPLE_ITEMS_SQL}))`;

/**
 * Something to look at in each app, which says what to try with it. No hours or moods:
 * those would be a day nobody had. Adds nothing while any example is still here.
 */
export async function addExamples(): Promise<boolean> {
  const [here] = await db.getAll(`${EXAMPLE_ITEMS_SQL} LIMIT 1`);
  if (here) return false;

  // One tag over all of them, to show what a tag does. A tag of that name is used as it is.
  const [tag] = await db.getAll<{ id: string }>("SELECT id FROM tags WHERE lower(name) = lower(?)", [TAG_NAME]);
  const tags = [tag?.id ?? (await createTag(TAG_NAME, "violet", starterId()))];
  const today = startOfDay(new Date());

  const first = { id: starterId(), title: "Press the circle to finish this, or swipe it right" };
  await createTask({ ...first, tags, dueDate: today });
  await createTask({ id: starterId(), title: "Open this to change its date, tags or priority", tags, dueDate: addDays(today, 1), priority: "high" });
  await createTask({ id: starterId(), title: "Look through How Dash works, in the menu", tags, priority: "low" });

  const bookmark = { id: starterId(), url: DASH_REPO_URL, title: "Dash on GitHub" };
  await createBookmark({ ...bookmark, note: "The web app: what it does, and how to run your own.", tags });
  await createBookmark({ id: starterId(), url: ANDROID_REPO_URL, title: "Dash for Android on GitHub", note: "New versions, and the guide to cloud sync.", tags });

  await createQuote({ id: starterId(), text: "Measure twice, cut once.", author: "Carpenters’ saying" });
  await createQuote({ id: starterId(), text: "The best time to plant a tree was twenty years ago. The second best time is now.", author: "Proverb" });

  // No schedule: one would add tasks of its own.
  const event = await createEvent({ id: starterId(), title: "Water the plants", tags });
  for (const days of [22, 15, 8, 1]) await logOccurrence(event, { id: starterId(), at: subDays(new Date(), days) });

  const note = await createUniqueNotePage("A first look at notes", null, { id: starterId(), properties: { emoji: "waving-hand" } });
  await addLines(note, null, starterNote({ task: first, bookmark, today }));
  await setEntityTags(note, "note", tags);
  return true;
}

async function addLines(pageId: string, parentBlockId: string | null, lines: readonly StarterLine[]): Promise<void> {
  let sortRank = getNextRank();
  const rows = lines.map(({ type, content }) => {
    const row = { id: starterId(), pageId, parentBlockId, type, content: content as JsonValue, sortRank };
    sortRank = getNextRank([sortRank]);
    return row;
  });
  await createNoteBlocks(rows);
  for (const [at, { under }] of lines.entries()) if (under) await addLines(pageId, rows[at].id, under);
}

/**
 * Deletes what Dash made, for good: every example, changed or not, and the starter
 * activities and moods nothing was logged with.
 */
export async function removeStarterSet(): Promise<void> {
  // First, so the tracker doesn't offer the set again as it goes.
  window.localStorage.setItem(STARTERS_DECLINED_KEY, "1");
  await purgeEntities(await db.getAll<{ kind: TrashKind; id: string }>(EXAMPLE_ITEMS_SQL));
  for (const { id } of await db.getAll<{ id: string }>(`SELECT id FROM tags WHERE ${isStarterSql()}`)) await deleteTag(id);
  await db.writeTransaction(async (tx) => {
    await tx.execute(`DELETE ${UNUSED_ACTIVITIES}`);
    await tx.execute(`DELETE ${UNUSED_MOODS}`);
  });
}
