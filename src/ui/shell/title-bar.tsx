"use client";
import { MagnifyingGlass, SidebarSimple } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { getDesktop, TRAFFIC_LIGHT_INSET, type WindowControls } from "@/platform/desktop";
import { cn } from "@/lib/utils";
import { springSoft } from "../motion";
import { IconButton, Kbd } from "../kit";
import { Mark } from "./mark";
import { useTitleStore } from "./title-store";

/**
 * Our own window header. The whole strip drags the window. On Windows the system still draws
 * minimise, maximise and close over the right end, in our colours, so snap layouts keep working.
 */
export function TitleBar({ onToggleSidebar, onSearch, collapsed }: { onToggleSidebar: () => void; onSearch: () => void; collapsed: boolean }) {
  const [controls, setControls] = useState<WindowControls>("none");
  const [win, setWin] = useState({ maximised: false, fullscreen: false, focused: true });
  const { title, progress } = useTitleStore();
  useEffect(() => { const d = getDesktop(); setControls(d.controls); return d.onWindowState(setWin); }, []);

  const inset = controls === "native-inset" && !win.fullscreen ? TRAFFIC_LIGHT_INSET : 0;
  return (
    <header className={cn("drag relative z-30 flex h-11 shrink-0 items-center transition-opacity duration-200", !win.focused && controls !== "none" && "opacity-65")} onDoubleClick={() => controls === "custom" && getDesktop().toggleMaximise()}>
      <div className="flex h-full shrink-0 items-center gap-2 pl-[18px]" style={{ width: collapsed && !inset ? 104 : "var(--sidebar-w)", minWidth: 104 + inset, paddingLeft: inset || undefined }}>
        <Mark size={21} />
        {!collapsed && <span className="text-[14px] font-semibold tracking-[-0.01em]">Chess Core</span>}
        <IconButton label="Toggle sidebar (Ctrl B)" size={30} className={collapsed ? "ml-1" : "ml-auto mr-2"} onClick={onToggleSidebar} onDoubleClick={(e) => e.stopPropagation()}>
          <SidebarSimple size={17} />
        </IconButton>
      </div>

      <div className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-3">
        <span className="text-small font-medium text-ink-2">{title}</span>
        {progress !== null && (
          <span className="block h-[5px] w-24 overflow-hidden rounded-full bg-press" role="progressbar" aria-label="Session progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <motion.span className="block h-full origin-left rounded-full bg-ink" initial={false} animate={{ scaleX: progress }} transition={springSoft} />
          </span>
        )}
      </div>

      <div className="ml-auto flex h-full items-center">
        <button type="button" onClick={onSearch} onDoubleClick={(e) => e.stopPropagation()} className="no-drag mr-2 flex h-[30px] items-center gap-2 rounded-[9px] pl-2.5 pr-1.5 text-small font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink">
          <MagnifyingGlass size={15} weight="bold" />Find<Kbd>Ctrl K</Kbd>
        </button>
        {controls === "native-overlay" && <div aria-hidden style={{ width: "calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, calc(100vw - 138px)))" }} />}
        {controls === "custom" && <WindowButtons maximised={win.maximised} />}
      </div>
    </header>
  );
}

function WindowButtons({ maximised }: { maximised: boolean }) {
  const d = getDesktop();
  const cls = "no-drag grid h-11 w-[46px] place-items-center text-ink-2 transition-colors duration-100 hover:bg-hover hover:text-ink active:bg-press";
  const s = { width: 10, height: 10, viewBox: "0 0 10 10", fill: "none", stroke: "currentColor", strokeWidth: 1.1 } as const;
  return (
    <div className="flex" onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Minimise" className={cls} onClick={d.minimise}><svg {...s}><path d="M0 5h10" /></svg></button>
      <button type="button" aria-label={maximised ? "Restore" : "Maximise"} className={cls} onClick={d.toggleMaximise}>
        {maximised ? <svg {...s}><rect x=".5" y="2.500" width="7" height="7" rx="1.500" /><path d="M2.500 2.500V2A1.500 1.500 0 0 1 4 .5h4A1.500 1.500 0 0 1 9.500 2v4A1.500 1.500 0 0 1 8 7.500h-.5" /></svg> : <svg {...s}><rect x=".5" y=".5" width="9" height="9" rx="1.800" /></svg>}
      </button>
      <button type="button" aria-label="Close" className={cn(cls, "hover:bg-[#c42b1c] hover:text-white active:bg-[#a32417]")} onClick={d.close}><svg {...s}><path d="m0 0 10 10M10 0 0 10" /></svg></button>
    </div>
  );
}
