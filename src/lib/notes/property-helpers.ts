import type { PropertyDefinitionConfig, PropertyType, ResolvedPageProperty } from "@/components/notes/page/types";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import { ITEM_COLOR_PALETTE, type ItemColor } from "@/lib/shared/item-colors";

export function parseDefinitionConfig(raw: string | null | undefined): PropertyDefinitionConfig {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return (typeof parsed === "object" && parsed !== null) ? (parsed as PropertyDefinitionConfig) : {};
  } catch {
    return {};
  }
}

export function resolveProperties(
  definitions: PropertyDefinitionRow[],
  customValues: Record<string, unknown>
): ResolvedPageProperty[] {
  const assignedIds = new Set(Object.keys(customValues));

  return definitions
    .filter((def) => assignedIds.has(def.id))
    .map((def) => ({
      definitionId: def.id,
      name: def.name ?? "",
      type: (def.type ?? "text") as PropertyType,
      config: parseDefinitionConfig(def.config),
      value: customValues[def.id] ?? null,
    }));
}

/** By position, from the option's own letters: a new order would recolor every option. */
const OPTION_COLORS: ItemColor[] = ["gray", "red", "orange", "yellow", "green", "blue", "purple", "pink"];

export function getOptionBadgeStyle(text: string) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  return ITEM_COLOR_PALETTE[OPTION_COLORS[Math.abs(hash) % OPTION_COLORS.length]].tag;
}
