import type { Metadata, Viewport } from "next";
import { Inter, Lora, Fraunces, Hanken_Grotesk, Bricolage_Grotesque, Geist_Mono } from "next/font/google";
import "./globals.css";
import { DEFAULT_DISPLAY_FONT, DISPLAY_FONT_STORAGE_KEY } from "@/lib/shared/display-font";
import { DRIFT_STORAGE_KEY } from "@/lib/shared/drift";
import { FIRST_RUN_KEY, MAYBE_NEW_ATTRIBUTE } from "@/lib/shared/first-run";
import { ThemeProvider } from "@/components/theme-provider";
import { PowerSyncProvider } from "@/components/powersync-provider";
import { CaptureProvider } from "@/components/capture/CaptureProvider";
import { AppUpdateWatcher } from "@/components/AppUpdateWatcher";
import { FlushOnHide } from "@/components/FlushOnHide";
import { CommandPaletteProvider } from "@/components/command/CommandPaletteProvider";
import { KeyboardInset } from "@/components/shell/KeyboardInset";
import { SystemBarColor } from "@/components/shell/SystemBarColor";
import { FocusRings } from "@/components/FocusRings";
import { PreventZoom } from "@/components/PreventZoom";
import { ToastProvider } from "@/components/toast/ToastProvider";
import { Analytics } from "@vercel/analytics/next";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const lora = Lora({ subsets: ["latin"], variable: "--font-serif" });
// Display/heading candidates — each exposes its own CSS var; the active one
// drives --font-heading via [data-display-font] (see globals.css + Settings).
// Fraunces is variable: opsz axis + font-optical-sizing:auto lets larger
// titles pick up more display character automatically.
const fraunces = Fraunces({ subsets: ["latin"], axes: ["opsz"], variable: "--font-fraunces", display: "swap" });
const hanken = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
// Monospace — fills the previously-dangling --font-geist-mono reference.
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

// Applied before paint so the chosen display font has no flash of the default,
// a background told to hold still never moves, and someone new never sees the
// dashboard's outline before the tour (`AppBootSkeleton`).
// Targets <body> (where the --font-* vars live); the inline script is body's
// first child, so document.body already exists when it runs.
const BODY_PREFS_INIT = `try{var f=localStorage.getItem("${DISPLAY_FONT_STORAGE_KEY}");if(f&&f!=="${DEFAULT_DISPLAY_FONT}")document.body.setAttribute("data-display-font",f);if(localStorage.getItem("${DRIFT_STORAGE_KEY}")==="off")document.body.setAttribute("data-drift","off");if(!localStorage.getItem("${FIRST_RUN_KEY}"))document.body.setAttribute("${MAYBE_NEW_ATTRIBUTE}","")}catch(e){}`;

export const metadata: Metadata = {
  title: "Dash.",
  description: "An offline-first productivity dashboard",
  manifest: "/manifest.json",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon-192x192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Dash.",
  },
};

export const viewport: Viewport = {
  // Until `SystemBarColor` can say what is on screen.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#050506" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        spellCheck={false}
        className={`${inter.variable} ${lora.variable} ${fraunces.variable} ${hanken.variable} ${bricolage.variable} ${geistMono.variable} font-sans min-h-screen flex flex-col antialiased bg-background text-foreground`}
      >
        <script dangerouslySetInnerHTML={{ __html: BODY_PREFS_INIT }} />
        <PreventZoom />
        <KeyboardInset />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SystemBarColor />
          <FocusRings />
          <PowerSyncProvider>
            {/* Outermost of the three: the capture sheet and the command
                palette's entity popup both render cards that toast, and a
                provider can only be used from inside its own subtree. */}
            {/* Below PowerSync, so pending edits have a database to land in. */}
            <FlushOnHide />
            <ToastProvider>
              {/* Inside the toast provider: an update offer is a toast. */}
              <AppUpdateWatcher />
              <CaptureProvider>
                <CommandPaletteProvider>
                  {/* App Shell Layout structure will be placed here or inside individual pages */}
                  <div className="flex flex-col md:flex-row h-screen overflow-hidden">
                    <main className="flex-1 overflow-y-auto relative">
                      {children}
                    </main>
                  </div>
                </CommandPaletteProvider>
              </CaptureProvider>
            </ToastProvider>
          </PowerSyncProvider>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
