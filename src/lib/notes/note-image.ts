/**
 * An open note as a PNG. The page is copied beside itself, out of sight, cleared
 * of what only makes sense on a screen, and drawn from there.
 */

/** Marks what a picture of the note leaves out. */
export const NOT_IN_PICTURE = "not-in-picture";

export class NoteTooLongError extends Error {}

/** Room round the page, which meets its own edges on a screen. */
const EDGE = 24;
const MOST_SIDE = 16_000;
const MOST_PIXELS = 40_000_000;

/** Pixels for each CSS pixel: sharp, unless the note is too long for one canvas. Null when even 1 is too much. */
export function pictureScale(width: number, height: number): number | null {
  const scale = Math.min(3, MOST_SIDE / Math.max(width, height), Math.sqrt(MOST_PIXELS / (width * height)));
  return scale < 1 ? null : scale;
}

/** The app's icons point into a separate file, which a picture can't load, so their shapes come in. */
async function bringInIcons(root: HTMLElement): Promise<void> {
  const files = new Map<string, Document>();
  for (const use of root.querySelectorAll("use")) {
    const [file, id] = (use.getAttribute("href") ?? "").split("#");
    if (!file || !id) continue;
    let sprite = files.get(file);
    if (!sprite) {
      sprite = new DOMParser().parseFromString(await (await fetch(file)).text(), "image/svg+xml");
      files.set(file, sprite);
    }
    const symbol = sprite.getElementById(id);
    if (!symbol) continue;
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const viewBox = symbol.getAttribute("viewBox");
    if (viewBox) shape.setAttribute("viewBox", viewBox);
    shape.setAttribute("width", "32");
    shape.setAttribute("height", "32");
    for (const child of symbol.childNodes) shape.appendChild(document.importNode(child, true));
    use.replaceWith(shape);
  }
}

function copyOf(sheet: HTMLElement): HTMLElement {
  const copy = sheet.cloneNode(true) as HTMLElement;
  // A field's text isn't in its markup.
  const fields = sheet.querySelectorAll("textarea");
  copy.querySelectorAll("textarea").forEach((field, i) => {
    const text = document.createElement("div");
    text.className = field.className;
    text.style.whiteSpace = "pre-wrap";
    // The title's lines are tight, and a field's box would cut the tail off a "g".
    text.style.overflow = "visible";
    text.textContent = fields[i].value || fields[i].placeholder;
    field.replaceWith(text);
  });
  copy.querySelectorAll(`.${NOT_IN_PICTURE}`).forEach((part) => part.remove());
  copy.querySelectorAll(".ProseMirror-selectednode, .note-image-selected").forEach((part) => part.classList.remove("ProseMirror-selectednode", "note-image-selected"));
  // Folded parts are in the note all the same.
  copy.querySelectorAll(".is-folded-away").forEach((part) => part.classList.remove("is-folded-away"));
  copy.querySelectorAll(".note-find").forEach((part) => part.classList.remove("note-find", "note-find-current"));
  copy.querySelectorAll("[contenteditable]").forEach((part) => part.removeAttribute("contenteditable"));
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  copy.style.cssText = `position:fixed;top:0;left:-10000px;box-sizing:border-box;width:${sheet.offsetWidth + EDGE * 2}px;padding:${EDGE}px;background:${getComputedStyle(document.body).backgroundColor}`;
  // The copy would start its entrance again, from nothing: a blank picture.
  for (const part of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    part.style.animation = "none";
    part.style.transition = "none";
  }
  return copy;
}

export async function pictureOfNote(sheet: HTMLElement): Promise<Blob> {
  const { toBlob } = await import("html-to-image");
  const copy = copyOf(sheet);
  // Beside the note, so it takes the same colours and type.
  sheet.parentElement!.appendChild(copy);
  // The picture's letters come out a hair wider, which would cut a label that just fits.
  for (const label of copy.querySelectorAll<HTMLElement>(".truncate")) {
    if (label.scrollWidth <= label.clientWidth) label.style.overflow = "visible";
  }
  try {
    await bringInIcons(copy);
    const width = copy.offsetWidth;
    const height = copy.offsetHeight;
    const pixelRatio = pictureScale(width, height);
    if (pixelRatio === null) throw new NoteTooLongError();
    const blob = await toBlob(copy, {
      width,
      height,
      pixelRatio,
      skipAutoScale: true,
      style: { position: "static", left: "0" },
      // One that won't load leaves a gap, not a failure.
      imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
    });
    if (!blob) throw new Error("The canvas gave no picture");
    return blob;
  } finally {
    copy.remove();
  }
}

/** A browser wants the copy asked for during the press, so it takes the picture as a promise. */
export async function copyPicture(picture: Promise<Blob>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
  } catch (error) {
    // The picture's own failure says more than the clipboard's.
    await picture;
    throw error;
  }
}
