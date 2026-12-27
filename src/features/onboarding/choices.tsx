"use client";
import { Check } from "@phosphor-icons/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

/** A short list where exactly one line is chosen. */
export function Choices<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: { value: T; label: string; detail?: string }[]; value: T; onChange: (v: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const k = (i + options.length) % options.length;
    refs.current[k]?.focus();
    onChange(options[k].value);
  };
  return (
    <div role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <div key={o.value} className={cn(i > 0 && "relative before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-line")}>
            <button
              ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); go(i + 1); }
                if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); go(i - 1); }
              }}
              className="group flex min-h-12 w-full items-center gap-4 rounded-[10px] py-2.5 pr-1 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className={cn("block font-medium transition-colors duration-150", on ? "text-ink" : "text-ink-2 group-hover:text-ink")}>{o.label}</span>
                {o.detail && <span className="mt-0.5 block text-small text-ink-2">{o.detail}</span>}
              </span>
              <Check size={17} weight="bold" aria-hidden className={cn("shrink-0 transition-opacity duration-150", on ? "opacity-100" : "opacity-0")} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
