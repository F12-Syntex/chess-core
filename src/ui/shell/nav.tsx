"use client";
import { ChartLineUp, Eye, GearSix, Notebook, Shapes, SunHorizon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LensIcon } from "../kit/lens-icons";
import { spring } from "../motion";
import { cn } from "@/lib/utils";
import { CUT_PIECES } from "../board/pieces-cut";

const PawnIcon = () => (
  <svg viewBox="14 18 72 80" width={19} height={19} fill="none" stroke="currentColor" strokeWidth={6.4} strokeLinejoin="round" aria-hidden><path d={CUT_PIECES.p} /></svg>
);

export const NAV = [
  { href: "/", label: "Today", icon: <SunHorizon size={19} />, group: 0 },
  { href: "/see/", label: "Board vision", icon: <Eye size={19} />, group: 1 },
  { href: "/patterns/", label: "Tactics", icon: <Shapes size={19} />, group: 1 },
  { href: "/structures/", label: "Pawn plans", icon: <LensIcon id="skeleton" size={19} />, group: 1 },
  { href: "/play/", label: "Play", icon: <PawnIcon />, group: 2 },
  { href: "/games/", label: "Games", icon: <Notebook size={19} />, group: 2 },
  { href: "/progress/", label: "Progress", icon: <ChartLineUp size={19} />, group: 2 },
  { href: "/settings/", label: "Settings", icon: <GearSix size={19} />, group: 3 },
];

/** Says what each group is for. */
const GROUPS = ["", "Practise one skill", "Play and look back", ""];

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const path = usePathname() ?? "/";
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/session") : path.startsWith(href.slice(0, -1)));
  const groups = [0, 1, 2, 3].map((g) => NAV.filter((n) => n.group === g));
  return (
    <nav aria-label="Main" className="flex shrink-0 flex-col gap-4 px-2.5 pb-3 pt-1 transition-[width] duration-300 ease-out-soft" style={{ width: "var(--sidebar-w)" }}>
      {groups.map((items, g) => (
        <div key={g} className={cn(g === 3 && "mt-auto")}>
        {GROUPS[g] && !collapsed && <p id={`nav-${g}`} className="truncate px-[9px] pb-1 text-tiny font-medium text-ink-2">{GROUPS[g]}</p>}
        <ul aria-labelledby={GROUPS[g] && !collapsed ? `nav-${g}` : undefined} className="flex flex-col gap-0.5">
          {items.map((n) => {
            const on = active(n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href} aria-current={on ? "page" : undefined} aria-label={collapsed ? n.label : undefined} title={collapsed ? n.label : undefined}
                  className={cn("relative flex h-9 items-center gap-3 rounded-[10px] px-[9px] text-[14.5px] font-medium transition-colors duration-150", on ? "text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
                >
                  {on && <motion.span layoutId="nav-active" transition={spring} className="absolute inset-0 rounded-[10px] bg-sheet shadow-card" />}
                  <span className="relative grid size-5 shrink-0 place-items-center">{n.icon}</span>
                  {!collapsed && <span className="relative truncate">{n.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
        </div>
      ))}
    </nav>
  );
}
