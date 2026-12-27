"use client";
import { useEffect, useState } from "react";
import { isTyping } from "@/lib/utils";
import { BoardPrefsContext } from "../board";
import { TooltipProvider } from "../kit";
import { Sidebar } from "./nav";
import { TitleBar } from "./title-bar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    // Below this width the board needs the room more than the labels do.
    const q = matchMedia("(max-width: 1180px)");
    const sync = () => setCollapsed(q.matches);
    sync();
    q.addEventListener("change", sync);
    return () => q.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !isTyping(e.target)) { e.preventDefault(); setCollapsed((c) => !c); } };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  return (
    <BoardPrefsContext value={{ pieceSet: "cut", coordinates: true, reduced: false }}>
      <TooltipProvider delayDuration={350}>
        <div className="flex h-dvh flex-col" style={{ "--sidebar-w": collapsed ? "60px" : "212px" } as React.CSSProperties}>
          <TitleBar collapsed={collapsed} onToggleSidebar={() => setCollapsed((c) => !c)} onSearch={() => {}} />
          <div className="flex min-h-0 flex-1">
            <Sidebar collapsed={collapsed} />
            <main className="min-w-0 flex-1 pb-2 pr-2"><div className="h-full overflow-hidden rounded-sheet bg-sheet shadow-sheet">{children}</div></main>
          </div>
        </div>
      </TooltipProvider>
    </BoardPrefsContext>
  );
}
