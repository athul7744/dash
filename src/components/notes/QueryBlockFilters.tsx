"use client";

import { useState, type ReactNode } from "react";
import { Calendar as CalendarIcon, X } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";

import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/shared/utils";
import { getTagDotClass } from "@/lib/tasks/colors";
import { PropertyIcon } from "@/components/notes/PropertyIcon";
import { QUERY_PILL, QueryMenu } from "@/components/notes/QueryBlockMenu";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import type { Tag as TagRecord } from "@/lib/powersync/AppSchema";
import type { QueryFilterCondition, QueryFilterOperator } from "@/lib/notes/query-block";
import { BUILT_IN_PROPERTIES, OPERATORS_BY_TYPE } from "@/lib/notes/query-block";
import { filterNeedsValue, isFilterReady, getPropertyName, getPropertyType, parseDuration, withOperator } from "./query-block-sql";
import { getOptionBadgeStyle, parseDefinitionConfig } from "@/lib/notes/property-helpers";

type TagRow = TagRecord & { id: string };

const FIELD = "h-11 min-w-0 px-3.5 text-base max-sm:h-11 sm:h-8 sm:px-3 sm:text-sm";

const OPERATOR_NAMES: Partial<Record<QueryFilterOperator, string>> = {
  eq: "is",
  neq: "is not",
  gt: "is more than",
  lt: "is less than",
  gte: "is at least",
  lte: "is at most",
};

const DURATION_UNITS = [
  { value: "d", name: "days" },
  { value: "w", name: "weeks" },
  { value: "m", name: "months" },
  { value: "y", name: "years" },
];

const OptionBadge = ({ name }: { name: string }) => (
  <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", getOptionBadgeStyle(name))}>{name}</span>
);

const TagDot = ({ color }: { color: string | null }) => <span className={cn("size-2.5 shrink-0 rounded-full", getTagDotClass(color || "slate"))} aria-hidden />;

function DateValue({ value, onChange }: { value: string; onChange: (value: unknown) => void }) {
  const [open, setOpen] = useState(false);
  const parsed = value ? parseISO(value) : undefined;
  const date = parsed && isValid(parsed) ? parsed : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={QUERY_PILL}>
        <CalendarIcon className="text-muted-foreground" aria-hidden />
        {date ? format(date, "MMM d, yyyy") : <span className="text-muted-foreground">Pick a date</span>}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          clearable
          onSelect={(next) => {
            onChange(next ? format(next, "yyyy-MM-dd") : undefined);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function FilterValue({ filter, definitions, allTags, onChange }: { filter: QueryFilterCondition; definitions: PropertyDefinitionRow[]; allTags: TagRow[]; onChange: (value: unknown) => void }) {
  const type = getPropertyType(filter.propertyId, definitions);
  const name = getPropertyName(filter.propertyId, definitions);
  const text = typeof filter.value === "string" || typeof filter.value === "number" ? String(filter.value) : "";
  const list = Array.isArray(filter.value) ? (filter.value as string[]) : text ? [text] : [];
  const flip = (value: string) => onChange(list.includes(value) ? list.filter((held) => held !== value) : [...list, value]);

  if (type === "date" || type === "date_meta") {
    if (filter.operator !== "is_within") return <DateValue value={text} onChange={onChange} />;
    const { amount, unit } = parseDuration(text) ?? { amount: 7, unit: "d" };
    return (
      <>
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          aria-label="How many"
          className={cn(FIELD, "w-20 tabular-nums sm:w-16")}
          value={amount}
          onChange={(event) => onChange(`${Math.max(1, parseInt(event.target.value, 10) || 1)}${unit}`)}
        />
        <QueryMenu label="Days, weeks, months or years" items={DURATION_UNITS} selected={[unit]} onPick={(next) => onChange(`${amount}${next}`)}>
          {DURATION_UNITS.find((one) => one.value === unit)?.name}
        </QueryMenu>
      </>
    );
  }

  if (type === "select") {
    const multiple = filter.operator === "is_any" || filter.operator === "is_none";
    const options = parseDefinitionConfig(definitions.find((one) => one.id === filter.propertyId)?.config).options ?? [];
    return (
      <QueryMenu
        label={`${name}: options`}
        items={options.map((option) => ({ value: option, name: option, content: <OptionBadge name={option} /> }))}
        selected={list}
        multiple={multiple}
        searchable={options.length > 7}
        empty="No options"
        onPick={multiple ? flip : onChange}
      >
        {list.length ? (
          <span className="flex min-w-0 gap-1 overflow-hidden">{list.map((option) => <OptionBadge key={option} name={option} />)}</span>
        ) : (
          <span className="text-muted-foreground">Choose</span>
        )}
      </QueryMenu>
    );
  }

  if (type === "tags") {
    const held = allTags.filter((tag) => list.includes(tag.id));
    return (
      <QueryMenu
        label="Tags to look for"
        items={allTags.map((tag) => ({ value: tag.id, name: tag.name ?? "", icon: <TagDot color={tag.color} /> }))}
        selected={list}
        multiple
        searchable={allTags.length > 7}
        empty="No tags"
        onPick={flip}
      >
        {held.length ? (
          <span className="flex min-w-0 items-center gap-2 overflow-hidden">
            {held.map((tag) => (
              <span key={tag.id} className="inline-flex min-w-0 items-center gap-1.5">
                <TagDot color={tag.color} />
                <span className="truncate">{tag.name}</span>
              </span>
            ))}
          </span>
        ) : (
          <span className="text-muted-foreground">Choose tags</span>
        )}
      </QueryMenu>
    );
  }

  const isNumber = type === "number";
  return (
    <Input
      type={isNumber ? "number" : "text"}
      inputMode={isNumber ? "decimal" : undefined}
      aria-label={`${name}: value`}
      placeholder={isNumber ? "0" : "Words to look for"}
      className={cn(FIELD, isNumber ? "w-24 tabular-nums" : "flex-1")}
      value={text}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** What a filter is held against, in a few words. Empty when nothing is chosen yet. */
export function describeFilterValue(filter: QueryFilterCondition, definitions: PropertyDefinitionRow[], allTags: { id: string; name: string | null }[]): string {
  if (!filterNeedsValue(filter.operator) || !isFilterReady(filter)) return "";
  const type = getPropertyType(filter.propertyId, definitions);
  const values = (Array.isArray(filter.value) ? filter.value : [filter.value]).map(String);
  if (type === "tags") return values.map((id) => allTags.find((tag) => tag.id === id)?.name).filter(Boolean).join(", ");
  if (type === "date" || type === "date_meta") {
    const duration = filter.operator === "is_within" ? parseDuration(values[0]) : null;
    if (duration) {
      const unit = DURATION_UNITS.find((one) => one.value === duration.unit)?.name ?? "";
      return `${duration.amount} ${duration.amount === 1 ? unit.slice(0, -1) : unit}`;
    }
    const date = parseISO(values[0]);
    return isValid(date) ? format(date, "MMM d, yyyy") : "";
  }
  return values.join(", ");
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-start gap-3">
    <span className="w-[70px] shrink-0 text-sm leading-[44px] text-muted-foreground sm:leading-8">{label}</span>
    <div className="flex min-w-0 flex-1 flex-wrap gap-2">{children}</div>
  </div>
);

/** One filter as a small chip that reads as a phrase. Its fields open under it, so a long list of filters stays short. */
export function FilterChip({
  filter,
  definitions,
  allTags,
  defaultOpen = false,
  onChange,
  onRemove,
}: {
  filter: QueryFilterCondition;
  definitions: PropertyDefinitionRow[];
  allTags: TagRow[];
  /** One just added opens to be filled in. */
  defaultOpen?: boolean;
  onChange: (updated: QueryFilterCondition) => void;
  onRemove: () => void;
}) {
  const type = getPropertyType(filter.propertyId, definitions);
  const name = getPropertyName(filter.propertyId, definitions);
  const operators = (OPERATORS_BY_TYPE[type] ?? OPERATORS_BY_TYPE.text).map((one) => ({ value: one.value, name: OPERATOR_NAMES[one.value] ?? one.label }));
  const operator = operators.find((one) => one.value === filter.operator)?.name ?? filter.operator;
  const value = describeFilterValue(filter, definitions, allTags);
  const isReady = isFilterReady(filter);

  return (
    <div className={cn("inline-flex h-8 max-w-full min-w-0 items-center rounded-full text-[13px]", isReady ? "bg-muted" : "border border-dashed border-input")}>
      <Popover defaultOpen={defaultOpen}>
        <PopoverTrigger
          aria-label={`Filter: ${name} ${operator} ${value || (isReady ? "" : "nothing yet")}`.trim()}
          className="relative flex h-full min-w-0 items-center gap-1 rounded-l-full pl-3 outline-none after:absolute after:-inset-y-1.5 after:inset-x-0 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="max-w-28 shrink-0 truncate font-medium">{name}</span>
          <span className="shrink-0 text-muted-foreground">{operator}{isReady ? "" : "…"}</span>
          {value ? <span className="min-w-0 truncate font-medium">{value}</span> : null}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 max-w-[calc(100vw-1.5rem)] gap-2 p-3">
          <Field label="Property">
            <QueryMenu
              label="Property to filter by"
              items={[...BUILT_IN_PROPERTIES, ...definitions].map((one) => ({
                value: one.id,
                name: one.name ?? "",
                icon: <PropertyIcon propertyId={one.id} definitions={definitions} size={16} className="text-muted-foreground" />,
              }))}
              selected={[filter.propertyId]}
              onPick={(propertyId) => {
                if (propertyId === filter.propertyId) return;
                const first = (OPERATORS_BY_TYPE[getPropertyType(propertyId, definitions)] ?? OPERATORS_BY_TYPE.text)[0].value;
                onChange(withOperator({ propertyId, operator: "is_empty" }, first));
              }}
            >
              <PropertyIcon propertyId={filter.propertyId} definitions={definitions} size={16} className="text-muted-foreground" />
              <span className="truncate">{name}</span>
            </QueryMenu>
          </Field>
          <Field label="Condition">
            <QueryMenu label={`${name}: condition`} items={operators} selected={[filter.operator]} onPick={(next) => onChange(withOperator(filter, next as QueryFilterOperator))}>
              {operator}
            </QueryMenu>
          </Field>
          {filterNeedsValue(filter.operator) ? (
            <Field label="Value">
              <FilterValue filter={filter} definitions={definitions} allTags={allTags} onChange={(next) => onChange({ ...filter, value: next })} />
            </Field>
          ) : null}
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label={`Remove the filter on ${name}`}
        title="Remove filter"
        onClick={onRemove}
        className="relative grid h-full w-8 shrink-0 place-items-center rounded-r-full text-muted-foreground outline-none transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}
