"use client";
import { useEffect, useRef } from "react";
import { isTyping } from "@/lib/utils";

/** Screen level keys. Names are `Enter`, `Escape`, `ArrowLeft` or a lower case letter or digit. */
export function useKeys(map: Record<string, (() => void) | null | undefined | false>) {
  const live = useRef(map);
  useEffect(() => { live.current = map; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector("[role=dialog]")) return;
      const fn = live.current[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!fn) return;
      const el = e.target as HTMLElement;
      // Someone moving with Tab means the control they are on. After a click, Enter means the main button.
      if (e.key === "Enter" && el.matches?.("a, button, [role=radio]") && el.matches(":focus-visible")) return;
      e.preventDefault();
      fn();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}
