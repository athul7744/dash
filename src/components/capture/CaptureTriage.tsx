"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2 } from "lucide-react";

import { Favicon } from "@/components/tasks/Favicon";
import { PlainTagPills } from "@/components/tags/TagPill";
import { TagSelector } from "@/components/tags/TagSelector";
import { TaskMetadataEditor } from "@/components/tasks/TaskMetadataEditor";
import { CaptureSaved } from "@/components/capture/CaptureSaved";
import { CAPTURE_APP, CaptureTypes } from "@/components/capture/CaptureTypes";
import { useToast } from "@/components/toast/ToastProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fetchBookmarkMetadata } from "@/lib/bookmarks/fetch-metadata";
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
import { getCurrentUserId } from "@/lib/shared/auth";
import { type IncomingSharePayload } from "@/lib/shared/share";
import { getApp } from "@/lib/shared/apps";
import { getLinkHost } from "@/lib/tasks/tasks";

const META_DEBOUNCE_MS = 450;

export function CaptureTriage({
  payload,
  mode,
  initialTarget,
  fixed = false,
  onSaved,
  onClose,
}: {
  payload: IncomingSharePayload;
  /** A type already chosen before the details were opened; otherwise it is guessed. */
  initialTarget?: CaptureTarget;
  mode: "page" | "modal";
  /** Adding one known thing: no choice of type, and its main field takes the caret. */
  fixed?: boolean;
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
        const meta = await fetchBookmarkMetadata(u);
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

  const fields = { url, title, text, author, dueDate, tags };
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
    else router.push("/");
  };

  const captureAnother = () => {
    setSaved(null);
    setTarget("bookmark");
    setUrl("");
    setTitle("");
    setText("");
    setAuthor("");
    setDueDate(undefined);
    setTags([]);
    titleEditedRef.current = false;
    textEditedRef.current = false;
  };

  if (saved) return <CaptureSaved result={saved} onOpen={mode === "modal" ? onClose : undefined} onAnother={captureAnother} onDone={handleDone} />;

  const urlField = (placeholder: string, takesFocus = false) => (
    <div className="flex h-10 items-center gap-2.5 rounded-full border border-input bg-field px-4 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 max-sm:h-[52px] max-sm:px-5">
      <span className="shrink-0 text-muted-foreground">
        {url.trim() ? <Favicon url={url} /> : <Link2 className="size-4" aria-hidden />}
      </span>
      <input
        type="url"
        inputMode="url"
        autoFocus={takesFocus}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-label="Link"
        placeholder={placeholder}
        className="h-full w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
      />
      {classification.platform ? (
        <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-muted-foreground">
          {PLATFORM_LABELS[classification.platform]}
        </span>
      ) : null}
    </div>
  );

  return (
    // A tag that opened its page from here would lose what hasn't been saved.
    <PlainTagPills value>
      <div className="flex flex-col gap-4">
        {fixed ? null : <CaptureTypes value={target} onChange={changeTarget} />}

        {metaLoading ? (
          <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Fetching details…
          </p>
        ) : null}

        {/* Target-specific fields (all bound to the shared title/text/url) */}
        {target === "bookmark" ? (
          <div className="flex flex-col gap-3">
            {urlField("https://example.com", fixed)}
            <Input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              aria-label="Title" placeholder="Title (auto-fetched if left blank)"
            />
            <Textarea
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              rows={2}
              aria-label="Note" placeholder="Note (optional)"
              className="resize-none"
            />
            <TagSelector selectedTagIds={tags} onSelectedTagIdsChange={setTags} density="default" triggerLabel="Tag" />
          </div>
        ) : target === "quote" ? (
          <div className="flex flex-col gap-3">
            <Textarea
              autoFocus={fixed}
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              rows={4}
              aria-label="Quote" placeholder="Quote"
              className="resize-none font-serif text-lg md:text-lg"
            />
            <Input value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Author" placeholder="Author" />
            {urlField("Source link (optional)")}
          </div>
        ) : target === "task" ? (
          <div className="flex flex-col gap-3">
            <Textarea
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              rows={3}
              aria-label="Task" placeholder="Task"
              className="resize-none"
            />
            {urlField("Link (optional)")}
            <TaskMetadataEditor
              dueDate={dueDate}
              onDueDateChange={setDueDate}
              selectedTagIds={tags}
              onSelectedTagIdsChange={setTags}
              density="default"
              dueDateFormat="MMM d, yyyy"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input value={title} onChange={(e) => onTitleChange(e.target.value)} aria-label="Note title" placeholder="Note title" />
            <Textarea
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              rows={5}
              aria-label="Note text" placeholder="Write something…"
              className="resize-none"
            />
            {urlField("Link (optional)")}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={handleDone} className="max-sm:h-11">
            Cancel
          </Button>
          <Button
            data-app={getApp(CAPTURE_APP[target]).id}
            onClick={handleSave}
            disabled={!canSave || saving}
            className="max-sm:h-[52px] max-sm:font-heading max-sm:text-[17px] max-sm:font-bold"
          >
            {saving ? "Saving…" : fixed ? "Save" : `Save to ${getApp(CAPTURE_APP[target]).name}`}
          </Button>
        </div>
      </div>
    </PlainTagPills>
  );
}
