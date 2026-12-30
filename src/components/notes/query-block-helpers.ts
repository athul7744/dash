import {
  Calendar as CalendarIcon,
  Check,
  Clock,
  Globe,
  Hash,
  List,
  Tag,
  Type,
} from "lucide-react";

import type { PropertyType } from "@/components/notes/page/types";

export const PROPERTY_TYPE_ICONS: Record<PropertyType | "title" | "date_meta" | "tags", typeof Type> = {
  text: Type,
  number: Hash,
  date: CalendarIcon,
  date_meta: Clock,
  select: List,
  checkbox: Check,
  url: Globe,
  title: Type,
  tags: Tag,
};
