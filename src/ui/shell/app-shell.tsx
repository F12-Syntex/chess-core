"use client";
import { Shapes } from "@phosphor-icons/react";
import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { MOTIFS } from "@/core/motifs/content";
import { SIGHT_DRILLS } from "@/core/sight/drills";
import { STRUCTURES } from "@/core/structures/content";
import { isTyping } from "@/lib/utils";
import { getDesktop } from "@/platform/desktop";
import { useSettings } from "@/platform/hooks";
import { BoardPrefsContext } from "../board";
import { LensIcon, TooltipProvider } from "../kit";
import { Sidebar } from "./nav";
import { Palette, type PaletteItem } from "./palette";
import { TitleBar } from "./title-bar";

const CHROME = { light: { background: "#f2f3f5", symbol: "#4a4f5a" }, dark: { background: "#101215", symbol: "#b9bec8" } };

const FIND: PaletteItem[] = [
  { group: "Ways to look", label: "All seven lenses", href: "/see/explore/", hint: "On any position", icon: <LensIcon id="control" /> },
  ...SIGHT_DRILLS.map((d) => ({ group: "Ways to look", label: d.name, href: `/see/drill/?id=${d.id}`, icon: <LensIcon id={d.lens} /> })),
  ...MOTIFS.map((m) => ({ group: "Patterns", label: m.name, href: `/patterns/motif/?id=${m.id}`, icon: <Shapes size={18} /> })),
  ...STRUCTURES.map((s) => ({ group: "Structures", label: s.name, hint: s.arises[0], href: `/structures/study/?id=${s.id}`, keywords: s.arises, icon: <LensIcon id="skeleton" /> })),
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { settings, ready } = useSettings();
  const [collapsed, setCollapsed] = useState(false);
  const [finding, setFinding] = useState(false);

  useEffect(() => {
    // Below this width the board needs the room more than the labels do.
    const q = matchMedia("(max-width: 1180px)");
    const sync = () => setCollapsed(q.matches);
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") { e.preventDefault(); setFinding((f) => !f); }
      if (key === "b" && !isTyping(e.target)) { e.preventDefault(); setCollapsed((c) => !c); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  useEffect(() => getDesktop().onCommand((c) => router.push(c === "settings" ? "/settings/" : "/games/?import=1")), [router]);

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { root.dataset.theme = settings.theme === "system" ? (dark.matches ? "dark" : "light") : settings.theme; };
    apply();
    // Read by the inline script in the layout, so the next start paints the right colours at once.
    localStorage.setItem("theme", settings.theme);
    getDesktop().setTheme(settings.theme, CHROME);
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [ready, settings.theme]);

  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemReduced(q.matches);
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);
  const reduced = settings.reducedMotion || systemReduced;
  useEffect(() => { document.documentElement.dataset.motion = reduced ? "reduced" : "full"; }, [reduced]);

  const prefs = useMemo(() => ({ pieceSet: settings.pieceSet, coordinates: settings.showCoordinates, reduced }), [settings.pieceSet, settings.showCoordinates, reduced]);

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <BoardPrefsContext value={prefs}>
        <TooltipProvider delayDuration={350}>
          <div className="flex h-dvh flex-col" style={{ "--sidebar-w": collapsed ? "60px" : "212px" } as React.CSSProperties}>
            <TitleBar collapsed={collapsed} onToggleSidebar={() => setCollapsed((c) => !c)} onSearch={() => setFinding(true)} />
            <div className="flex min-h-0 flex-1">
              <Sidebar collapsed={collapsed} />
              <main className="min-w-0 flex-1 pb-2 pr-2"><div className="h-full overflow-hidden rounded-sheet bg-sheet shadow-sheet">{children}</div></main>
            </div>
          </div>
          <Palette open={finding} onOpenChange={setFinding} items={FIND} />
        </TooltipProvider>
      </BoardPrefsContext>
    </MotionConfig>
  );
}
