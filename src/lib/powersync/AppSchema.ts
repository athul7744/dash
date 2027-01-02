import { column, Schema, Table } from '@powersync/web';

/**
 * Indexes here are local to this device's SQLite database — PowerSync builds
 * them over the same `json_extract` expressions its views select, so a query
 * written against the view uses them. Nothing about them reaches Supabase, and
 * adding one needs no migration: the next launch rebuilds the index.
 *
 * Every index below backs a filter that runs on a screen the user opens often,
 * or one that re-runs on every write to its table. A column that is only ever
 * read back by id is left alone — `id` is the primary key already, and each
 * extra index is paid for on every insert.
 */

export const tasksTable = new Table(
  {
    user_id: column.text,
    parent_id: column.text,
    title: column.text,
    due_date: column.text,
    priority: column.text,
    link: column.text,
    state: column.text,
    created_at: column.text,
    updated_at: column.text,
    completed_at: column.text
  },
  // `parent`: the subtask lookup the tasks list and the entity popup run for
  // every visible parent. `due` and `completed`: the day surface's two windows
  // and the dashboard's dated list.
  { indexes: { parent: ['parent_id'], due: ['due_date'], completed: ['completed_at'] } }
);

export const tagsTable = new Table({
  user_id: column.text,
  name: column.text,
  color: column.text,
  created_at: column.text
});

export const timeLogsTable = new Table(
  {
    user_id: column.text,
    activity_name: column.text,
    start_timestamp: column.text,
    duration_minutes: column.integer,
    created_at: column.text
  },
  // Every tracker read is a window over this column, and painting one cell
  // re-runs all of them — the week grid, the year grids and the dashboard's
  // hours.
  { indexes: { start: ['start_timestamp'] } }
);

export const activityTypesTable = new Table({
  user_id: column.text,
  name: column.text,
  color: column.text,
  category: column.text, // one of ACTIVITY_CATEGORIES; drives tracker widget semantics
  created_at: column.text
});

export const dailyRatingsTable = new Table(
  {
    user_id: column.text,
    rating_date: column.text,
    score: column.integer,
    created_at: column.text
  },
  // One day (the mood picker, the hero) or a range of them (the year grid).
  { indexes: { date: ['rating_date'] } }
);

export const moodsTable = new Table({
  user_id: column.text,
  label: column.text,
  color: column.text, // a color name from ACTIVITY_COLORS
  value: column.integer, // ordinal (worst→best); this is the number stored in daily_ratings.score
  created_at: column.text
});

/** A key that encrypts items, itself encrypted under a password. Never holds the key or the password as they are. */
export const encryptionKeysTable = new Table({
  user_id: column.text,
  purpose: column.text, // what it is for, e.g. 'notes'
  wrapped_key: column.text, // base64
  kdf: column.text, // JSON: how the password becomes the key that opens this one
  version: column.integer,
  created_at: column.text,
  updated_at: column.text
});

/**
 * An item's private content, encrypted. A save adds a row and deletes the one it was
 * based on, so two devices saving at once leave two rows and lose nothing.
 */
export const encryptedItemsTable = new Table(
  {
    user_id: column.text,
    item_type: column.text, // e.g. 'note'
    item_id: column.text, // no foreign key: the app deletes these with their item
    key_id: column.text, // encryption_keys.id
    version: column.integer, // the format of `data`
    data: column.text, // base64
    created_at: column.text
  },
  { indexes: { item: ['item_type', 'item_id'] } }
);

/** Where notes live: a tree by `parent_id`. A note is in one folder or in none. */
export const foldersTable = new Table({
  user_id: column.text,
  name: column.text,
  color: column.text, // a color name from TAG_COLORS
  parent_id: column.text, // another folder; NULL = top level
  sort_rank: column.text,
  created_at: column.text,
  updated_at: column.text
});

export const pagesTable = new Table(
  {
    user_id: column.text,
    title: column.text,
    properties: column.text, // stored as JSON string
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text, // soft-delete marker (trash); NULL = live
    folder_id: column.text // the folder a note is in; NULL = none
  },
  // An open folder's notes, and those in every folder or none, newest first.
  { indexes: { folder: ['folder_id', 'updated_at'], updated: ['updated_at'] } }
);

export const blocksTable = new Table(
  {
    user_id: column.text,
    page_id: column.text,
    parent_block_id: column.text,
    type: column.text,
    content: column.text, // stored as JSON string
    sort_rank: column.text,
    updated_at: column.text,
    deleted_at: column.text // soft-delete marker (trash); NULL = live
  },
  // Hot path: "all items of one app" (WHERE page_id = ? AND type = ?) and note-block loads by page.
  // `updated` is for the search index, which looks for what changed after every edit: without it
  // each look reads every block, saved articles included.
  { indexes: { page_type: ['page_id', 'type'], updated: ['updated_at'] } }
);

export const edgesTable = new Table(
  {
    source_block_id: column.text, // generic source entity id (block id or task id)
    target_id: column.text, // generic target entity id
    user_id: column.text,
    type: column.text // 'page_ref' (legacy note wikilink) | 'ref' (id-bound any-entity link)
  },
  // Outbound links (WHERE source_block_id = ?) and backlinks (WHERE target_id = ?).
  { indexes: { source: ['source_block_id'], target: ['target_id'] } }
);

export const entityTagsTable = new Table(
  {
    user_id: column.text,
    entity_id: column.text, // a task, block, or page id (all global uuids)
    entity_kind: column.text, // 'task' | 'bookmark' | 'event' | 'note'
    tag_id: column.text
  },
  // "entities under a tag" (WHERE tag_id = ?) and "tags of an entity" (WHERE entity_id = ?).
  // With `tag_id` in it too, counting the tags of every note reads the index alone.
  { indexes: { by_tag: ['tag_id'], by_entity_tag: ['entity_id', 'tag_id'] } }
);

export const attachmentsTable = new Table(
  {
    user_id: column.text,
    page_id: column.text,
    block_id: column.text,
    file_path: column.text,
    sync_state: column.text,
    mime_type: column.text,
    file_name: column.text
  },
  // A card looks its preview image up by owner, one query per card on screen,
  // and this table grows with every image the app ever downloads.
  { indexes: { block: ['block_id'], page: ['page_id'] } }
);

export const propertyDefinitionsTable = new Table({
  user_id: column.text,
  name: column.text,
  type: column.text, // 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'url'
  config: column.text, // stored as JSON string (e.g. select options)
  created_at: column.text
});

/**
 * Changes the server refused for good, kept so they aren't lost: once an upload
 * is marked done, the next download overwrites the local row. On this device only.
 */
export const rejectedUploadsTable = new Table(
  {
    table_name: column.text,
    row_id: column.text,
    kind: column.text, // 'put' | 'patch' | 'delete'
    data: column.text, // the change, as JSON
    reason: column.text, // the server's message
    created_at: column.text
  },
  { localOnly: true }
);

/** What this device remembers for itself, such as which locked notes it has cleared the old copies of. */
export const deviceStateTable = new Table({ value: column.text }, { localOnly: true });

export const AppSchema = new Schema({
  tasks: tasksTable,
  tags: tagsTable,
  time_logs: timeLogsTable,
  activity_types: activityTypesTable,
  daily_ratings: dailyRatingsTable,
  moods: moodsTable,
  folders: foldersTable,
  encryption_keys: encryptionKeysTable,
  encrypted_items: encryptedItemsTable,
  pages: pagesTable,
  blocks: blocksTable,
  edges: edgesTable,
  entity_tags: entityTagsTable,
  attachments: attachmentsTable,
  property_definitions: propertyDefinitionsTable,
  rejected_uploads: rejectedUploadsTable,
  device_state: deviceStateTable
});

export type Database = (typeof AppSchema)['types'];
export type Task = Database['tasks'];
export type Tag = Database['tags'];
export type TimeLog = Database['time_logs'];
export type ActivityType = Database['activity_types'];
export type DailyRating = Database['daily_ratings'];
export type PageRecord = Database['pages'];
export type BlockRecord = Database['blocks'];
export type EntityTagRecord = Database['entity_tags'];
export type AttachmentRecord = Database['attachments'];
export type PropertyDefinitionRecord = Database['property_definitions'];
