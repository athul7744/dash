"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";

import { useToast } from "@/components/toast/ToastProvider";
import { applyUpdate, checkForUpdate } from "@/lib/shared/app-update";

import { RowAction, Rows, SettingsSection } from "./rows";

export function UpdateSection() {
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const { toast } = useToast();

  // An installed app has no reload gesture, so this is the deliberate way to
  // pull in a deployment. Applying reloads the page, so nothing follows it.
  const checkUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      if (await checkForUpdate()) {
        await applyUpdate();
        return;
      }
      toast({ message: "You're on the latest version." });
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <SettingsSection title="Updates">
      <Rows>
        <RowAction icon={RefreshCw} busy={checkingUpdate} label={checkingUpdate ? "Checking…" : "Check for updates"} onClick={() => void checkUpdate()} />
      </Rows>
    </SettingsSection>
  );
}
