"use client";

import { useEffect, useState } from "react";
import { Bell, Loader2 } from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { getPushSubscriptionState, subscribeToPush, unsubscribeFromPush, type PushState } from "@/lib/shared/notifications";

import { ROW, Rows, RowText, SettingsSection } from "./rows";

export function NotificationsSection() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getPushSubscriptionState().then((s) => {
      if (active) setState(s);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async (next: boolean) => {
    setBusy(true);
    try {
      if (next) {
        await subscribeToPush();
      } else {
        await unsubscribeFromPush();
      }
      setState(await getPushSubscriptionState());
    } finally {
      setBusy(false);
    }
  };

  const unsupported = state === "unsupported";
  const denied = state === "denied";
  const checked = state === "subscribed";

  let hint = "Tracker reminders and daily task summaries.";
  if (unsupported) hint = "Not supported in this browser.";
  else if (denied) hint = "Blocked. Turn notifications on in your browser settings.";

  return (
    <SettingsSection>
      <Rows>
        <div className={ROW}>
          <RowText icon={Bell} label="Push notifications" hint={hint} />
          {busy && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
          <Switch
            aria-label="Push notifications"
            checked={checked}
            onCheckedChange={handleToggle}
            disabled={busy || unsupported || denied || state === null}
          />
        </div>
      </Rows>
    </SettingsSection>
  );
}
