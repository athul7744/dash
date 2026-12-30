/** Getting a vault's files from the user: a folder, a zip of it, or the files themselves. */

export type VaultPick = "folder" | "zip" | "files";

const ZIP_ACCEPT = ".zip,application/zip,application/x-zip-compressed,application/octet-stream";

export function isMarkdownFile(file: File): boolean {
  return /\.(md|markdown)$/i.test(file.name);
}

/**
 * Open the system's picker. Null when it was closed without choosing.
 *
 * Plain files are asked for without a type: Android has none for `.md`, and would
 * grey out the very files wanted.
 */
export function pickVaultFiles(kind: VaultPick): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (kind === "folder") {
      // Not in the TS DOM lib.
      input.setAttribute("webkitdirectory", "");
    } else if (kind === "zip") {
      input.accept = ZIP_ACCEPT;
    }
    input.multiple = kind !== "zip";
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

/** Markdown files on a drag payload, for dropping a note into the editor. */
export function markdownFilesFrom(data: DataTransfer | null | undefined): File[] {
  if (!data?.files?.length) return [];
  return Array.from(data.files).filter(isMarkdownFile);
}
