import type { ReactNode } from "react";

import { ScreenTransition } from "@/components/motion/ScreenTransition";

export default function Template({ children }: { children: ReactNode }) {
  return <ScreenTransition>{children}</ScreenTransition>;
}
