"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlignLeft, Link2, Loader2, Type } from "lucide-react";

import { Favicon } from "@/components/tasks/Favicon";
import { PlainTagPills } from "@/components/tags/TagPill";
import { FormTagsRow } from "@/components/tags/FormTagsRow";
import { RemindButton, RemindPanel } from "@/components/tasks/RemindButton";
import { TaskMetadataEditor } from "@/components/tasks/TaskMetadataEditor";
import { CaptureSaved } from "@/components/capture/CaptureSaved";
import { CAPTURE_APP, CaptureTypes } from "@/components/capture/CaptureTypes";
import { quoteTextClass } from "@/components/quotes/look";
import { FormHead } from "@/components/shell/FormHead";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { FORM_HEADLINE, FORM_ICON, FORM_INPUT, FORM_ROW, FORM_SUBMIT } from "@/components/ui/form-rows";
import { fetchPageMetadata } from "@/lib/web-fetch/client";
import {
  buildCaptureInput,
  saveCapture,
  type CaptureResult,
} from "@/lib/shared/capture-actions";
import {
  canSaveCapture,
  captureFields,
  classifyShare,
  fitCaptureFields,
  PLATFORM_LABELS,
  type CaptureTarget,
} from "@/lib/shared/capture";
import type { RemindPlan } from "@/lib/tasks/remind-plan";
import { getCurrentUserId } from "@/lib/shared/auth";
import { type IncomingSharePayload } from "@/lib/shared/share";
import { getApp } from "@/lib/shared/apps";
import { cn } from "@/lib/shared/utils";
import { getDueDateInfo, getLinkHost } from "@/lib/tasks/tasks";

const META_DEBOUNCE_MS = 450;

export function CaptureTriage({
  payload,
  mode,
  initialTarget,
  fixed = false,
  heading,
  onSaved,
  onClose,
}: {
  payload: IncomingSharePayload;
  /** A type already chosen before the details were opened; otherwise it is guessed. */
  initialTarget?: CaptureTarget;
  mode: "page" | "modal";
  /** Adding one known thing: no choice of type, and its main field takes the caret. */
  fixed?: boolean;
  /** The dialog's title, set in the head. */
  heading?: React.ReactNode;
  /** Called on save, instead of showing where it went. */
  onSaved?: (result: CaptureResult) => void;
  onClose?: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const classification = useMemo(() => classifyShare(payload), [payload]);

  // Shared field model — one title/text/url reused across every target, so
  // fetched metadata and edits persist when the type changes.
  const initial = useMemo(() => {
    const fields = captureFields(payload, classification.link);
    return initialTarget ? fitCaptureFields(initialTarget, fields) : fields;
  }, [classification.link, initialTarget, payload]);

  const [target, setTarget] = useState<CaptureTarget>(initialTarget ?? classification.target);
  const [url, setUrl] = useState(initial.url);
  const [title, setTitle] = useState(initial.title);
  const [text, setText] = useState(initial.text);
  const [author, setAuthor] = useState("");
  const [dueDate, setDueDate] = useState<Date | undefined>(undefined);
  const [remind, setRemind] = useState<RemindPlan | null>(null);
  const [remindOpen, setRemindOpen] = useState(false);
  const remindDue = dueDate && getDueDateInfo(dueDate).when === "later" ? dueDate : null;
  const [tags, setTags] = useState<string[]>([]);
  const [metaLoading, setMetaLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CaptureResult | null>(null);

  // Don't clobber fields the user (or the share payload) already filled.
  // A task's title that is only its address still wants the page's name.
  const titleEditedRef = useRef(Boolean(initial.title) && initial.title !== initial.url);
  const textEditedRef = useRef(Boolean(initial.text));

  // Auto-fetch page metadata for a URL and fill title/description into the
  // shared fields (which render into whichever chip is active).
  useEffect(() => {
    const u = url.trim();
    if (!u || !getLinkHost(u)) return;
    let cancelled = false;
    // Toggle loading inside the deferred callback (not synchronously in the
    // effect body) to avoid a cascading-render on every keystroke.
    const timer = setTimeout(async () => {
      setMetaLoading(true);
      try {
        const meta = await fetchPageMetadata(u);
        if (cancelled || !meta) return;
        if (!titleEditedRef.current && meta.title?.trim()) setTitle(meta.title.trim());
        if (!textEditedRef.current && meta.description?.trim()) setText(meta.description.trim());
      } finally {
        if (!cancelled) setMetaLoading(false);
      }
    }, META_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setMetaLoading(false);
    };
  }, [url]);

  /** Each type has its own main field, so what was typed moves to the one now asked for. */
  const changeTarget = (next: CaptureTarget) => {
    const fitted = fitCaptureFields(next, { url, title: title === text ? "" : title, text, author: "", tags: [] });
    if (fitted.title !== title) titleEditedRef.current = Boolean(fitted.title) && fitted.title !== fitted.url;
    setTarget(next);
    setUrl(fitted.url);
    setTitle(fitted.title);
    setText(fitted.text);
  };

  const onTitleChange = (v: string) => {
    titleEditedRef.current = true;
    setTitle(v);
  };
  const onTextChange = (v: string) => {
    textEditedRef.current = true;
    setText(v);
  };

  const fields = { url, title, text, author, dueDate, remind, tags };
  const canSave = canSaveCapture(target, fields);

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      if (!(await getCurrentUserId())) return; // not signed in — bail (proxy normally prevents this)
      const result = await saveCapture(buildCaptureInput(target, fields));
      if (onSaved) onSaved(result);
      else setSaved(result);
    } catch {
      toast({ message: "Couldn't save that", kind: "failed" });
    } finally {
      setSaving(false);
    }
  };

  const handleDone = () => {
    if (mode === "modal") onClose?.();
    else router.replace("/");
  };

  const captureAnother = () => {
    setSaved(null);
    setTarget("bookmark");
    setUrl("");
    setTitle("");
    setText("");
    setAuthor("");
    setDueDate(undefined);
    setRemind(null);
    setRemindOpen(false);
    setTags([]);
    titleEditedRef.current = false;
    textEditedRef.current = false;
  };

  if (saved) {
    return (
      <>
        {heading}
        <CaptureSaved result={saved} onOpen={mode === "modal" ? onClose : undefined} onAnother={captureAnother} replace={mode !== "modal"} onDone={handleDone} />
      </>
    );
  }

  const app = getApp(CAPTURE_APP[target]);

  const linkIcon = metaLoading ? (
    <Loader2 role="status" aria-label="Fetching details" className="size-[18px] animate-spin" />
  ) : url.trim() ? (
    <Favicon url={url} />
  ) : (
    <Link2 className="size-[18px]" aria-hidden />
  );
  const linkField = {
    type: "url",
    inputMode: "url",
    value: url,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setUrl(e.target.value),
    "aria-label": "Link",
  } as const;
  const platform = classification.platform ? (
    <span className="shrink-0 rounded-full bg-app/15 px-2.5 py-1 text-xs font-medium text-app">{PLATFORM_LABELS[classification.platform]}</span>
  ) : null;

  const linkRow = (placeholder: string) => (
    <div className={FORM_ROW}>
      <span className="grid size-[18px] shrink-0 place-items-center text-muted-foreground">{linkIcon}</span>
      <input {...linkField} placeholder={placeholder} className={FORM_INPUT} />
      {platform}
    </div>
  );

  return (
    // A tag that opened its page from here would lose what hasn't been saved.
    <PlainTagPills value>
      <form
        data-app={app.id}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void handleSave();
          }
        }}
      >
        <FormHead mark={target === "quote" ? "“" : app.icon} title={heading} inset={mode === "page"}>
          {target === "bookmark" ? (
            <div className="flex items-center gap-3.5">
              <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-app/20 text-app">{linkIcon}</span>
              <input {...linkField} autoFocus={fixed} placeholder="Paste a link" className={cn(FORM_HEADLINE, "text-[22px]")} />
              {platform}
            </div>
          ) : target === "quote" ? (
            <>
              <textarea
                autoFocus={fixed}
                value={text}
                onChange={(e) => onTextChange(e.target.value)}
                rows={2}
                aria-label="Quote"
                placeholder="Write a quote…"
                className={cn("field-sizing-content max-h-[40dvh] min-h-[76px] w-full resize-none bg-transparent text-foreground outline-none placeholder:text-foreground/55", quoteTextClass(text))}
              />
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                aria-label="Author"
                placeholder="Author or source"
                className="h-11 w-full min-w-0 bg-transparent font-serif text-base text-foreground/80 italic outline-none placeholder:text-foreground/55 sm:h-9"
              />
            </>
          ) : target === "task" ? (
            <textarea
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              rows={1}
              aria-label="Task"
              placeholder="What needs doing?"
              className={cn(FORM_HEADLINE, "field-sizing-content max-h-[40dvh] resize-none text-2xl")}
            />
          ) : (
            <input value={title} onChange={(e) => onTitleChange(e.target.value)} aria-label="Note title" placeholder="Note title" className={FORM_HEADLINE} />
          )}
        </FormHead>

        {fixed ? null : (
          <div className="pt-4 pb-1">
            <CaptureTypes value={target} onChange={changeTarget} />
          </div>
        )}

        <div className="py-2">
          {target === "bookmark" ? (
            <div className={FORM_ROW}>
              <Type className={FORM_ICON} aria-hidden />
              <input value={title} onChange={(e) => onTitleChange(e.target.value)} aria-label="Title" placeholder="Title, or leave it to the page" className={FORM_INPUT} />
            </div>
          ) : null}
          {target === "bookmark" || target === "note" ? (
            <div className={cn(FORM_ROW, "items-start py-3.5 sm:py-3")}>
              <AlignLeft className={cn(FORM_ICON, "mt-[3px]")} aria-hidden />
              <textarea
                value={text}
                onChange={(e) => onTextChange(e.target.value)}
                rows={target === "note" ? 4 : 2}
                aria-label={target === "note" ? "Note text" : "Note"}
                placeholder={target === "note" ? "Write something…" : "Why you kept it (optional)"}
                className="field-sizing-content max-h-[40dvh] min-w-0 flex-1 resize-none bg-transparent font-serif text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>
          ) : null}
          {target === "bookmark" ? null : linkRow(target === "quote" ? "Where it's from (optional)" : "Link (optional)")}
          {target === "task" ? (
            <>
              <div className={FORM_ROW}>
                <TaskMetadataEditor
                  dueDate={dueDate}
                  onDueDateChange={setDueDate}
                  selectedTagIds={tags}
                  onSelectedTagIdsChange={setTags}
                  density="default"
                  dueDateFormat="MMM d, yyyy"
                  showTags={false}
                  className="mt-0 -ml-2"
                />
                {remindDue ? <RemindButton plan={remind} due={remindDue} open={remindOpen} controls="capture-remind" onToggle={() => setRemindOpen(!remindOpen)} /> : null}
              </div>
              {remindDue ? <RemindPanel id="capture-remind" plan={remind} due={remindDue} open={remindOpen} onClose={() => setRemindOpen(false)} onChange={setRemind} className="px-0" /> : null}
            </>
          ) : null}
          {target === "bookmark" || target === "task" ? <FormTagsRow tagIds={tags} onChange={setTags} /> : null}
        </div>

        <Button type="submit" disabled={!canSave || saving} className={FORM_SUBMIT}>
          {saving ? "Saving…" : fixed ? "Save" : `Save to ${app.name}`}
        </Button>
        {/* A dialog has its own way out. */}
        {mode === "page" ? (
          <Button type="button" variant="ghost" onClick={handleDone} className="mt-2 w-full text-muted-foreground max-sm:h-11">
            Cancel
          </Button>
        ) : null}
      </form>
    </PlainTagPills>
  );
}
