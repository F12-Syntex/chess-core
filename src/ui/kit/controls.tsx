"use client";
import { Dialog as RDialog, Slider as RSlider, Switch as RSwitch, Tooltip as RTooltip } from "radix-ui";
import { X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { IconButton } from "./button";

export function Switch({ label, ...props }: React.ComponentProps<typeof RSwitch.Root> & { label: string }) {
  return (
    <RSwitch.Root aria-label={label} {...props} className="relative h-[26px] w-[44px] shrink-0 rounded-full bg-ink-4 transition-colors duration-200 data-[state=checked]:bg-ink">
      <RSwitch.Thumb className="block size-[22px] translate-x-[2px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-out-soft data-[state=checked]:translate-x-[20px] dark:data-[state=checked]:bg-sheet" />
    </RSwitch.Root>
  );
}

export function Slider({ label, className, valueText, ...props }: React.ComponentProps<typeof RSlider.Root> & { label: string; valueText?: string }) {
  return (
    <RSlider.Root {...props} className={cn("relative flex h-7 w-full touch-none items-center", className)}>
      <RSlider.Track className="relative h-[5px] grow rounded-full bg-press">
        <RSlider.Range className="absolute h-full rounded-full bg-ink" />
      </RSlider.Track>
      <RSlider.Thumb aria-label={label} aria-valuetext={valueText} className="relative block size-[22px] rounded-full after:absolute after:-inset-2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.1),0_2px_6px_rgb(0_0_0/0.2)] transition-transform duration-150 active:scale-95" />
    </RSlider.Root>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={cn("inline-grid h-[21px] min-w-[21px] shrink-0 place-items-center rounded-[6px] bg-well px-1.5 font-sans text-[11.5px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--line)]", className)}>{children}</kbd>;
}

export function Tooltip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content side={side} sideOffset={8} className="z-50 max-w-[260px] rounded-[10px] bg-ink px-3 py-1.5 text-small font-medium text-on-ink shadow-pop data-[state=delayed-open]:animate-[pop_.16s_var(--ease-out-soft)]">
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}
export const TooltipProvider = RTooltip.Provider;

export function Dialog({ open, onOpenChange, title, description, children, className, footer }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children?: React.ReactNode; className?: string; footer?: React.ReactNode;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/25 data-[state=open]:animate-[fade_.18s_ease-out] dark:bg-black/50" />
        <RDialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("fixed left-1/2 top-1/2 z-50 flex max-h-[84vh] w-[min(520px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[20px] bg-raised shadow-pop data-[state=open]:animate-[dialog_.26s_var(--ease-out-soft)]", className)}
        >
          <div className="flex items-start gap-4 px-6 pb-2 pt-5">
            <div className="min-w-0 flex-1">
              <RDialog.Title className="text-title">{title}</RDialog.Title>
              {description && <RDialog.Description className="mt-1 text-body text-ink-2">{description}</RDialog.Description>}
            </div>
            <RDialog.Close asChild><IconButton label="Close" size={32} className="-mr-2"><X size={16} weight="bold" /></IconButton></RDialog.Close>
          </div>
          <div className="scroll-area min-h-0 flex-1 px-6 pb-6 pt-2">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
