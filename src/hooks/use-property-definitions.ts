"use client";

import { useCachedQuery } from "@/hooks/use-cached-query";

import type { PropertyDefinitionRecord } from "@/lib/powersync/AppSchema";

export type PropertyDefinitionRow = PropertyDefinitionRecord & { id: string };

export const ALL_PROPERTY_DEFINITIONS = "SELECT id, user_id, name, type, config, created_at FROM property_definitions ORDER BY created_at ASC";

export function usePropertyDefinitions() {
  const { data = [], isLoading } = useCachedQuery<PropertyDefinitionRow>(ALL_PROPERTY_DEFINITIONS);

  return {
    definitions: data,
    isLoading,
  };
}
