"use client";

import dynamic from "next/dynamic";

/** Loaded when it is first opened: its list of names is 350 KB. */
export const IconPicker = dynamic(() => import("./IconPickerPanel").then((panel) => panel.IconPickerPanel), {
  ssr: false,
  loading: () => <div className="h-[330px] w-72 max-sm:h-[calc(45dvh+8rem)] max-sm:w-full" />,
});
