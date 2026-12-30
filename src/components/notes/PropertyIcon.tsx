"use client";

import { SpriteIcon } from "@/components/notes/SpriteIcon";
import type { PropertyDefinitionRow } from "@/hooks/use-property-definitions";
import { parseDefinitionConfig } from "@/lib/notes/property-helpers";
import { cn } from "@/lib/shared/utils";

import { PROPERTY_TYPE_ICONS } from "./query-block-helpers";
import { getPropertyType } from "./query-block-sql";

/**
 * A property's icon: the one it was given, else the one its type implies.
 *
 * `size` is the sprite's pixel size; `className` sizes the fallback, which is an
 * SVG component that takes its dimensions from classes.
 */
export function PropertyIcon({
  propertyId,
  definitions,
  size = 14,
  className,
}: {
  propertyId: string;
  definitions: PropertyDefinitionRow[];
  size?: number;
  className?: string;
}) {
  const custom = parseDefinitionConfig(definitions.find((d) => d.id === propertyId)?.config).icon;
  if (custom) return <SpriteIcon name={custom} size={size} className="shrink-0" />;

  const Icon = PROPERTY_TYPE_ICONS[getPropertyType(propertyId, definitions)] ?? PROPERTY_TYPE_ICONS.text;
  return <Icon className={cn("shrink-0", className)} />;
}
