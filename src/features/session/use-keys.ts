"use client";
import { useEffect, useRef } from "react";
import { isTyping } from "@/lib/utils";

/**
 * Screen-wide keys, by `event.key` in lower case. Enter belongs to a control reached with Tab. After a click it means
 * the main button. Nothing fires behind a dialog.
 */
export function useKeys(keys: Record<string, (() => void) | undefined | false>) {
  const latest = useRef(keys);
  useEffect(() => { latest.current = keys; });
  useEffect(() => {
    let tabbed = false;
    const onPointer = () => { tabbed = false; };
    const on = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbed = true;
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const run = latest.current[e.key.toLowerCase()];
      if (!run || document.querySelector('[role="dialog"]')) return;
      if (e.key === "Enter" && (e.target as HTMLElement).closest?.("button, a, [data-board]") && tabbed) return;
      e.preventDefault();
      run();
    };
    addEventListener("keydown", on);
    addEventListener("pointerdown", onPointer, true);
    return () => { removeEventListener("keydown", on); removeEventListener("pointerdown", onPointer, true); };
  }, []);
}
