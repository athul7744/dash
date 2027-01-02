import { v4 as uuidv4 } from "uuid";

/**
 * What Dash made itself, rather than the person, has an id that ends like this. So it
 * can all be found and removed at once, on any device it synced to, with no list kept.
 * Never change it: items made with the old one would stay for good.
 */
const MARK = "-da5e57a27e25";

export const starterId = () => uuidv4().slice(0, -MARK.length) + MARK;

/** For a WHERE: whether `column` holds such an id. */
export const isStarterSql = (column = "id") => `${column} LIKE '%${MARK}'`;
const NOT_STARTER = `id NOT LIKE '%${MARK}'`;

/** Set on a device where the set was turned down or removed, so the tracker doesn't offer it again. */
export const STARTERS_DECLINED_KEY = "starters-declined";

/** What has been tried, read off what is there, so a step ticks wherever it was done. The examples don't count. */
export const TRIED_SQL = `SELECT
  EXISTS (SELECT 1 FROM tasks WHERE ${NOT_STARTER}) AS task,
  EXISTS (SELECT 1 FROM time_logs) AS hours,
  EXISTS (SELECT 1 FROM daily_ratings) AS mood,
  EXISTS (SELECT 1 FROM pages WHERE json_extract(properties, '$.kind') IS NULL AND ${NOT_STARTER}) AS note,
  EXISTS (SELECT 1 FROM blocks WHERE type IN ('bookmark', 'quote') AND ${NOT_STARTER}) AS kept,
  EXISTS (SELECT 1 FROM blocks WHERE type = 'event' AND ${NOT_STARTER}) AS event,
  EXISTS (SELECT 1 FROM entity_tags WHERE NOT (${isStarterSql("entity_id")} AND ${isStarterSql("tag_id")})) AS tag,
  EXISTS (SELECT 1 FROM edges WHERE NOT ${isStarterSql("source_block_id")}) AS link`;
