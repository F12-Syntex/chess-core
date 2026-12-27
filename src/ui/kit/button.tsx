"use client";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const button = cva(
  "no-drag inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-[background-color,color,transform,box-shadow,opacity] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        /** One per screen. */
        primary: "bg-ink text-on-ink hover:opacity-88",
        secondary: "bg-raised text-ink shadow-card hover:bg-well",
        quiet: "text-ink-2 hover:bg-hover hover:text-ink",
        danger: "text-bad-text hover:bg-bad/10",
      },
      size: {
        sm: "h-8 rounded-[9px] px-3 text-small",
        md: "h-10 rounded-[11px] px-4 text-body",
        lg: "h-12 rounded-[14px] px-6 text-[16px]",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type Variants = VariantProps<typeof button>;

export function Button({ className, variant, size, type = "button", ...props }: React.ComponentProps<"button"> & Variants) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...props} />;
}
export function ButtonLink({ className, variant, size, ...props }: React.ComponentProps<typeof Link> & Variants) {
  return <Link className={cn(button({ variant, size }), className)} {...props} />;
}

export function IconButton({ label, className, active, size = 36, type = "button", ...props }: React.ComponentProps<"button"> & { label: string; active?: boolean; size?: number }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      style={{ width: size, height: size }}
      className={cn(
        "no-drag grid shrink-0 place-items-center rounded-[10px] text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink active:bg-press disabled:pointer-events-none disabled:opacity-35",
        active && "bg-press text-ink",
        className,
      )}
      {...props}
    />
  );
}
