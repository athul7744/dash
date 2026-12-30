import type { NotePageRow } from "@/hooks/use-notes";

export type NoteTag = {
  id: string;
  key: string;
  name: string;
  color: string;
};

export type NormalizedNotePage = NotePageRow & {
  summary: string | null;
  tags: NoteTag[];
  emoji: string | null;
  /** The page's banner image, for the card cover. Null when it has none. */
  bannerAttachmentId: string | null;
  /** Where the banner is cropped, as a vertical percent. */
  bannerAlign: number;
};

export const PROPERTY_TYPES = ["text", "number", "date", "select", "checkbox", "url"] as const;
export type PropertyType = typeof PROPERTY_TYPES[number];

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  select: "Select",
  checkbox: "Checkbox",
  url: "URL",
};

export type PropertyDefinitionConfig = {
  options?: string[];
  icon?: string;
};

export type ResolvedPageProperty = {
  definitionId: string;
  name: string;
  type: PropertyType;
  config: PropertyDefinitionConfig;
  value: unknown;
};

/** What a page needs to be listed by name. */
export type PageLink = { id: string; title: string | null; emoji: string | null; properties?: string | null };

/** One tag and every page that carries it. */
export type TagDirectoryEntry = {
  id: string;
  name: string;
  color: string;
  pages: PageLink[];
};

export type OutlineEntry = {
  blockId: string;
  indentLevel: number;
  level: number;
  text: string;
};
