"use client";

import { useTheme } from "next-themes";
import { Monitor, Moon, Sun, Waves, type LucideIcon } from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { useDisplayFont } from "@/hooks/use-display-font";
import { useDrift } from "@/hooks/use-drift";
import { DISPLAY_FONTS } from "@/lib/shared/display-font";
import { cn } from "@/lib/shared/utils";

import { ROW, Rows, RowText, SettingsSection } from "./rows";

/** Theme, display font and motion. */
export function AppearanceSections() {
  return (
    <>
      <ThemeSection />
      <DisplayFontSection />
      <MotionSection />
    </>
  );
}

const THEME_OPTIONS: { value: string; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function ThemeSection() {
  const { theme, setTheme } = useTheme();

  return (
    <SettingsSection title="Theme">
      <div role="group" aria-label="Theme" className="flex gap-2">
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = theme === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={cn(
                "inline-flex h-[46px] flex-1 items-center justify-center gap-2 rounded-full font-heading text-[15px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:h-10",
                active ? "bg-foreground text-background" : "bg-muted hover:bg-accent"
              )}
              aria-pressed={active}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
    </SettingsSection>
  );
}

function DisplayFontSection() {
  const { font, setFont } = useDisplayFont();

  return (
    <SettingsSection title="Display font">
      <div role="group" aria-label="Display font" className="grid grid-cols-2 gap-2.5">
        {DISPLAY_FONTS.map(({ value, label, cssVar }) => {
          const active = font === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setFont(value)}
              className={cn(
                "rounded-2xl border-2 bg-card px-4 py-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                active ? "border-app" : "border-border hover:border-foreground/25"
              )}
              aria-pressed={active}
              aria-label={label}
            >
              <span className="block text-[27px] leading-[1.15] font-bold" style={{ fontFamily: cssVar }}>
                Dash<span className="text-app">.</span>
              </span>
              <span className="block truncate text-[13px] text-muted-foreground">{label}</span>
            </button>
          );
        })}
      </div>
    </SettingsSection>
  );
}

function MotionSection() {
  const { on, setOn } = useDrift();

  return (
    <SettingsSection title="Motion">
      <Rows>
        <div className={ROW}>
          <RowText icon={Waves} label="Moving background" hint="Color that moves behind Dash, Search, and the top of Quotes and Bookmarks." />
          <Switch aria-label="Moving background" checked={on} onCheckedChange={setOn} />
        </div>
      </Rows>
    </SettingsSection>
  );
}
