"use client";

import { useCallback } from "react";

import { useStoredChoice } from "@/hooks/use-stored-choice";
import { DRIFT_STORAGE_KEY } from "@/lib/shared/drift";

const CHOICES = [{ value: "on" }, { value: "off" }] as const;

/** Reads and writes the moving-background setting for the Settings switch. */
export function useDrift() {
  const [choice, setChoice] = useStoredChoice(DRIFT_STORAGE_KEY, CHOICES, "on");

  const setOn = useCallback((next: boolean) => {
    setChoice(next ? "on" : "off");
    if (next) document.body.removeAttribute("data-drift");
    else document.body.setAttribute("data-drift", "off");
  }, [setChoice]);

  return { on: choice === "on", setOn };
}
