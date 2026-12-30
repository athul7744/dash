import { createClient } from "@/lib/supabase/client";

/** Postgres and its API, saying that a table isn't there. */
export const isMissingTable = (code: string | null | undefined) => code === "42P01" || code === "PGRST205";

/** Something newer than the server's tables, with a message to show as it is. */
export class ServerOutdatedError extends Error {}

export const SERVER_OUTDATED = "Your Supabase project needs an update first. The steps are in SETUP.md, under “Update a project”.";

const key = (table: string) => `server-table:${process.env.NEXT_PUBLIC_SUPABASE_URL}:${table}`;

/**
 * Make sure the account has a table that was added after its project was set up.
 * Without it the first row written would fail to upload for good, and hold back
 * every change after it. Asked once per server, then remembered.
 */
export async function requireServerTable(table: string): Promise<void> {
  if (window.localStorage.getItem(key(table))) return;
  const { error, status } = await createClient().from(table).select("id").limit(1);
  if (isMissingTable(error?.code)) throw new ServerOutdatedError(SERVER_OUTDATED);
  if (error) throw new ServerOutdatedError(status === 0 ? "Go online once first, to check that your account can keep this." : "Couldn't check that your account can keep this. Try again.");
  window.localStorage.setItem(key(table), "1");
}
