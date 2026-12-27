import { Tags } from "lucide-react";

import { SelectedTagPills } from "@/components/tags/SelectedTagPills";
import { TagSelector } from "@/components/tags/TagSelector";
import { FORM_ICON, FORM_ROW } from "@/components/ui/form-rows";
import { cn } from "@/lib/shared/utils";

/** An add form's tags: the picked ones in their own colours, then the way to add. */
export function FormTagsRow({ tagIds, onChange, maxSelected }: { tagIds: string[]; onChange: (tagIds: string[]) => void; maxSelected?: number }) {
  return (
    <div className={cn(FORM_ROW, "flex-wrap justify-between gap-y-1 py-1.5")}>
      <span className="flex items-center gap-3">
        <Tags className={FORM_ICON} aria-hidden />
        Tags
      </span>
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        <SelectedTagPills tagIds={tagIds} linked={false} className="justify-end" />
        <TagSelector
          selectedTagIds={tagIds}
          onSelectedTagIdsChange={onChange}
          triggerLabel="Add"
          triggerProps={{ "aria-label": "Add a tag" }}
          triggerClassName="h-11 rounded-full bg-muted px-4 text-sm sm:h-8 sm:px-3"
          popoverWidthClassName="w-[220px]"
          showSelectedTags={false}
          maxSelected={maxSelected}
          align="end"
        />
      </div>
    </div>
  );
}
