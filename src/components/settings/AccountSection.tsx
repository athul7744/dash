"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Mail } from "lucide-react";

import { clearRememberedQueries } from "@/hooks/use-cached-query";
import { createClient } from "@/lib/supabase/client";

import { ROW, RowAction, Rows, RowText, SettingsSection } from "./rows";

/** Who is signed in. */
export function AccountSection({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (active) setEmail(data.session?.user.email ?? null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await createClient().auth.signOut();
    // Nothing of this account's should be on screen for the next one.
    clearRememberedQueries();
    onClose();
    router.push("/login");
    router.refresh();
  };

  return (
    <SettingsSection>
      <Rows>
        <div className={ROW}>
          <RowText icon={Mail} label={email ?? "—"} />
        </div>
        <RowAction icon={LogOut} label="Sign out" danger onClick={() => void handleLogout()} />
      </Rows>
    </SettingsSection>
  );
}
