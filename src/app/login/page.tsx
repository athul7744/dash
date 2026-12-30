"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { sanitizeNextPath } from "@/lib/shared/share";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      const next = sanitizeNextPath(searchParams.get("next"));
      router.push(next);
      router.refresh();
    }
  };

  return (
    <main data-app="home" className="flex min-h-full flex-col items-center justify-center bg-background px-6 py-10 text-foreground">
      <form onSubmit={handleLogin} className="flex w-full max-w-[320px] flex-col gap-3">
        <h1 className="app-dot mb-7 text-center font-heading text-5xl leading-none font-bold tracking-tight">Dash</h1>

        <Input
          type="email"
          required
          autoComplete="email"
          aria-label="Email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12 px-5 max-sm:h-12"
        />
        <PasswordInput
          required
          autoComplete="current-password"
          aria-label="Password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-12 px-5 max-sm:h-12"
        />

        {error ? <p role="alert" className="px-1 text-center text-sm text-destructive">{error}</p> : null}

        <Button type="submit" disabled={loading} className="mt-1 h-12 font-heading text-base font-bold max-sm:h-12">
          {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </main>
  );
}
