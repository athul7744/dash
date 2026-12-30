"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@powersync/react";
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  Database,
  Filter,
  Plus,
} from "lucide-react";

import { QueryMenu } from "@/components/notes/QueryBlockMenu";
import { PropertyIcon } from "@/components/notes/PropertyIcon";
import { SpriteIcon } from "@/components/notes/SpriteIcon";
import { usePropertyDefinitions } from "@/hooks/use-property-definitions";
import { useEntityTags } from "@/hooks/use-entity-tags";
import type { QueryBlockConfig, QueryFilterCondition, QuerySortConfig } from "@/lib/notes/query-block";
import { BUILT_IN_PROPERTIES, OPERATORS_BY_TYPE } from "@/lib/notes/query-block";
import { decodeQueryConfig, encodeQueryConfig } from "@/lib/notes/query-block-content";
import { parseCustomPropertyValues } from "@/lib/notes/properties";
import { normalizePageEmoji, parseProperties } from "@/components/notes/page/utils";

import { type QueryResultRow, buildQuerySQL, getPropertyName } from "./query-block-sql";
import { FilterChip } from "./QueryBlockFilters";
import { InlineCellValue } from "./QueryBlockCells";
import { useAllTags } from "@/hooks/use-tags";

// Result-table column widths (px). The title column flexes from this minimum;
// data columns are fixed. Kept as constants so the inner wrapper's computed
// min-width stays in sync with the actual column sizing.
const TITLE_COL_MIN_PX = 160;
const DATA_COL_PX = 132;

const HEAD_BUTTON =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-app-tint aria-expanded:text-app sm:h-8 [&_svg]:size-4 [&_svg]:shrink-0";

// --- Sortable column header ---
function SortableHeader({
  label,
  propertyId,
  sort,
  onSort,
}: {
  label: string;
  propertyId: string;
  sort?: QuerySortConfig;
  onSort: (sort: QuerySortConfig | undefined) => void;
}) {
  const isActive = sort?.propertyId === propertyId;
  const direction = isActive ? sort.direction : null;

  const handleClick = () => {
    if (!isActive) {
      onSort({ propertyId, direction: "asc" });
    } else if (direction === "asc") {
      onSort({ propertyId, direction: "desc" });
    } else {
      onSort(undefined);
    }
  };

  return (
    <button
      type="button"
      aria-label={`Sort by ${label}${direction ? `, now ${direction === "asc" ? "ascending" : "descending"}` : ""}`}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-1 text-left text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:underline sm:min-h-9"
      onClick={handleClick}
    >
      <span className="truncate">{label}</span>
      {isActive && direction === "asc" && <ArrowUp className="size-3.5 shrink-0 text-app" />}
      {isActive && direction === "desc" && <ArrowDown className="size-3.5 shrink-0 text-app" />}
    </button>
  );
}

// --- Main component ---
export function QueryBlockView({
  content,
  onUpdateContent,
  onOpenPageReference,
}: {
  content: string | null | undefined;
  onUpdateContent: (content: unknown) => void;
  onOpenPageReference?: (title: string) => void;
}) {
  const config = useMemo(() => decodeQueryConfig(content), [content]);
  const { definitions } = usePropertyDefinitions();
  const [isEditing, setIsEditing] = useState(config.filters.length === 0);
  const { tags: allTags } = useAllTags();

  const { sql, params } = useMemo(() => buildQuerySQL(config, definitions), [config, definitions]);
  const { data: results = [] } = useQuery<QueryResultRow>(sql, params);
  // Tags for the result pages, batched from entity_tags for the tags column.
  const rowTags = useEntityTags(useMemo(() => results.map((r) => r.id), [results]));

  const columns = config.columns ?? [];

  const updateConfig = useCallback(
    (next: QueryBlockConfig) => {
      onUpdateContent(encodeQueryConfig(next));
    },
    [onUpdateContent]
  );

  // The filter just added, whose fields open by themselves.
  const [added, setAdded] = useState<number | null>(null);

  const addFilter = () => {
    setAdded(config.filters.length);
    const firstProp = BUILT_IN_PROPERTIES[0];
    const ops = OPERATORS_BY_TYPE[firstProp.type];
    const newFilter: QueryFilterCondition = {
      propertyId: firstProp.id,
      operator: ops[0].value,
    };
    updateConfig({ ...config, filters: [...config.filters, newFilter] });
  };

  const updateFilter = (index: number, updated: QueryFilterCondition) => {
    const next = [...config.filters];
    next[index] = updated;
    updateConfig({ ...config, filters: next });
  };

  const removeFilter = (index: number) => {
    setAdded(null);
    updateConfig({ ...config, filters: config.filters.filter((_, i) => i !== index) });
  };

  const getPageProperties = (row: QueryResultRow): Record<string, unknown> => parseProperties(row.properties);
  const getPageEmoji = (row: QueryResultRow): string | null => normalizePageEmoji(getPageProperties(row).emoji);

  const getCellValue = (row: QueryResultRow, propertyId: string): unknown => {
    if (propertyId === "__created_at__") return row.created_at;
    if (propertyId === "__updated_at__") return row.updated_at;
    const props = getPageProperties(row);
    const custom = parseCustomPropertyValues(props);
    return custom[propertyId] ?? null;
  };

  return (
    <div className="overflow-hidden rounded-[18px] border border-border bg-card">
      <div className="flex min-h-12 items-center gap-2 border-b border-border py-0.5 pr-1.5 pl-3.5 font-sans">
        <Database className="size-4 shrink-0 text-app" aria-hidden />
        <span className="text-sm font-semibold">Query</span>
        <span className="text-sm text-muted-foreground tabular-nums">{results.length}</span>
        <div className="note-edit-only ml-auto flex items-center">
          <button type="button" aria-expanded={isEditing} className={HEAD_BUTTON} onClick={() => setIsEditing(!isEditing)}>
            <Filter aria-hidden />
            Filters
            {config.filters.length > 0 ? <span className="tabular-nums">{config.filters.length}</span> : null}
          </button>
          <QueryMenu
            label="Columns"
            align="end"
            multiple
            chevron={false}
            triggerClassName={HEAD_BUTTON}
            items={[...BUILT_IN_PROPERTIES.filter((one) => one.id !== "__title__"), ...definitions].map((one) => ({
              value: one.id,
              name: one.name ?? "",
              icon: <PropertyIcon propertyId={one.id} definitions={definitions} size={16} className="text-muted-foreground" />,
            }))}
            selected={columns}
            onPick={(id) => updateConfig({ ...config, columns: columns.includes(id) ? columns.filter((held) => held !== id) : [...columns, id] })}
          >
            <Columns3 aria-hidden />
            Columns
          </QueryMenu>
        </div>
      </div>

      {isEditing && (
        <div className="note-edit-only flex flex-wrap items-center gap-x-2 gap-y-3 border-b border-border px-3.5 py-3 font-sans">
          {config.filters.map((filter, index) => (
            <FilterChip
              key={index}
              filter={filter}
              definitions={definitions}
              allTags={allTags}
              defaultOpen={index === added}
              onChange={(updated) => updateFilter(index, updated)}
              onRemove={() => removeFilter(index)}
            />
          ))}
          <button
            type="button"
            onClick={addFilter}
            className="relative inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-app outline-none after:absolute after:-inset-y-1.5 after:inset-x-0 hover:bg-app-tint focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" aria-hidden />
            Add filter
          </button>
          {config.filters.length === 0 ? <span className="text-[13px] text-muted-foreground">Showing every note</span> : null}
        </div>
      )}

      {/* Results */}
      <div className="py-0.5">
        {results.length === 0 ? (
          <div className="py-5 text-center text-sm text-muted-foreground">No matching notes</div>
        ) : (
          <div className="overflow-x-auto">
            <div style={{ minWidth: `max(100%, ${TITLE_COL_MIN_PX + columns.length * DATA_COL_PX}px)` }}>
              {/* Column headers */}
              <div className="flex items-stretch border-b border-border/50">
                <div className="flex flex-1 items-center px-3.5" style={{ minWidth: TITLE_COL_MIN_PX }}>
                  <SortableHeader
                    label="Title"
                    propertyId="__title__"
                    sort={config.sort}
                    onSort={(sort) => updateConfig({ ...config, sort })}
                  />
                </div>
                {columns.map((colId) => {
                  return (
                    <div key={colId} className="shrink-0 flex items-center gap-1 border-l border-border/50 px-3" style={{ width: DATA_COL_PX }}>
                      <PropertyIcon
                        propertyId={colId}
                        definitions={definitions}
                        size={12}
                        className="h-3 w-3 opacity-60"
                      />
                      {colId === "__tags__" ? (
                        // A note can have several tags, so there is nothing to sort by.
                        <span className="truncate text-[13px] font-medium text-muted-foreground">Tags</span>
                      ) : (
                        <SortableHeader
                          label={getPropertyName(colId, definitions)}
                          propertyId={colId}
                          sort={config.sort}
                          onSort={(sort) => updateConfig({ ...config, sort })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Rows */}
              {results.map((row) => {
                const emoji = getPageEmoji(row);
                return (
                  <div
                    key={row.id}
                    className="flex items-stretch border-b border-border/50 last:border-b-0 hover:bg-accent/30 transition-colors group"
                  >
                    <div className="flex min-h-11 flex-1 items-center gap-2 px-3.5 sm:min-h-10" style={{ minWidth: TITLE_COL_MIN_PX }}>
                      {emoji && <SpriteIcon name={emoji} size={16} className="shrink-0" />}
                      <button
                        type="button"
                        className="min-h-11 min-w-0 truncate text-left text-[15px] font-medium outline-none hover:underline focus-visible:underline sm:min-h-10 sm:text-sm"
                        onClick={() => onOpenPageReference?.(row.title)}
                      >
                        {row.title}
                      </button>
                    </div>
                    {columns.map((colId) => (
                      <div key={colId} className="shrink-0 flex items-center border-l border-border/50 px-3 text-[13px]" style={{ width: DATA_COL_PX }}>
                        <InlineCellValue
                          pageId={row.id}
                          propertyId={colId}
                          value={getCellValue(row, colId)}
                          definitions={definitions}
                          allTags={allTags}
                          tagIds={rowTags.get(row.id) ?? []}
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {results.length >= (config.limit ?? 20) && (
          <div className="border-t border-border/50 py-2.5 text-center text-[13px] text-muted-foreground">
            Showing the first {config.limit ?? 20}
          </div>
        )}
      </div>
    </div>
  );
}
