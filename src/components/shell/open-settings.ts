/**
 * Asks whoever owns the settings dialog to open it.
 *
 * Settings is a dialog rather than a route, and `AppHeader` mounts the one copy,
 * alongside the importer it opens. An event lets a menu anywhere reach it.
 */
export const OPEN_SETTINGS_EVENT = "dash:open-settings";

export function dispatchOpenSettings() {
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT));
}
