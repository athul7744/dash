import { createLucideIcon } from "lucide-react";

/** Dash's own icon as a line icon. The same tiles as `scripts/generate-app-icon.mjs`. */
export const DashIcon = createLucideIcon("dash", [
  ["path", { d: "M4,3h5a1,1 0 0 1 1,1v7a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z", key: "tall-left" }],
  ["path", { d: "M15,3h2a4,4 0 0 1 4,4a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z", key: "top-right" }],
  ["path", { d: "M15,12h5a1,1 0 0 1 1,1v3a5,5 0 0 1 -5,5h-1a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z", key: "tall-right" }],
  ["path", { d: "M4,16h5a1,1 0 0 1 1,1v3a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z", key: "low-left" }],
]);
