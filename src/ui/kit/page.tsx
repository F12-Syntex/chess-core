"use client";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import Link from "next/link";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { rise } from "../motion";

/** Scrolling text page with one reading column. */
export function Page({ children, width = 860, className }: { children: React.ReactNode; width?: number; className?: string }) {
  return (
    <div className="scroll-area h-full">
      <motion.div {...rise} className={cn("mx-auto px-10 pb-16 pt-10", className)} style={{ maxWidth: width + 80 }}>{children}</motion.div>
    </div>
  );
}

export function PageHeader({ title, lead, action, back }: { title: string; lead?: React.ReactNode; action?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-8">
      {back && (
        <Link href={back.href} className="-ml-2 mb-3 inline-flex items-center gap-1 rounded-[9px] py-1 pl-1.5 pr-2.5 text-small font-medium text-ink-2 hover:bg-hover hover:text-ink">
          <CaretLeft size={14} weight="bold" />{back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-8">
        <div className="min-w-0">
          <h1 className="text-display">{title}</h1>
          {lead && <p className="mt-2 max-w-[58ch] text-body text-ink-2">{lead}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

export function Section({ title, aside, children, className }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("mb-10", className)}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="text-head">{title}</h2>
          {aside && <div className="text-small text-ink-3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rows separated by hairlines, no boxes inside boxes. */
export function List({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("-mx-3 [&>li+li]:before:absolute [&>li+li]:before:inset-x-3 [&>li+li]:before:top-0 [&>li+li]:before:h-px [&>li+li]:before:bg-line", className)}>{children}</ul>;
}

export function Row({ href, onClick, lead, title, detail, trail, chevron = true, className }: {
  href?: string; onClick?: () => void; lead?: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; trail?: React.ReactNode; chevron?: boolean; className?: string;
}) {
  const inner = (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        {detail && <span className="mt-0.5 block text-small text-ink-2">{detail}</span>}
      </span>
      {trail}
      {(href || onClick) && chevron && <CaretRight size={14} weight="bold" className="shrink-0 text-ink-4 transition-transform duration-150 group-hover:translate-x-0.5" />}
    </>
  );
  const cls = cn("group flex w-full items-center gap-4 rounded-[12px] px-3 py-3 text-left transition-colors duration-150", (href || onClick) && "hover:bg-hover active:bg-press", className);
  return (
    <li className="relative">
      {href ? <Link href={href} className={cls}>{inner}</Link> : onClick ? <button type="button" onClick={onClick} className={cls}>{inner}</button> : <div className={cls}>{inner}</div>}
    </li>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="grid place-items-center rounded-[18px] bg-well px-8 py-14 text-center">
      <h3 className="text-head">{title}</h3>
      {children && <p className="mt-1.5 max-w-[42ch] text-body text-ink-2">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-[12px] bg-hover", className)} />;
}
