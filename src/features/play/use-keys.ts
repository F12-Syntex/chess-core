"use client";
import { useEffect, useRef, useState } from "react";
import { isTyping } from "@/lib/utils";

export type KeyMap = Record<string, (() => void) | false | null | undefined>;

export const dialogOpen = () => !!document.querySelector('[role="dialog"][data-state="open"]');

let byKeyboard = false;
/** Takes focus off a board that only has it because it was clicked, so no cursor shows up on it. */
export function releaseBoard() {
  const el = document.activeElement;
  if (!byKeyboard && el instanceof HTMLElement && el.matches("[data-board]")) el.blur();
}

/**
 * Screen shortcuts. Names are `KeyboardEvent.key`, letters in lower case.
 * A square clicked with the mouse leaves focus on the board, where Enter would choose that square again.
 * So Enter belongs to the board only while it is being worked by keyboard.
 */
export function useKeys(map: KeyMap) {
  const latest = useRef(map);
  useEffect(() => { latest.current = map; });
  useEffect(() => {
    const onPointer = () => { byKeyboard = false; };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") byKeyboard = true;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat && e.key === "Enter" || isTyping(e.target) || dialogOpen()) return;
      const el = e.target instanceof Element ? e.target : null;
      const board = el?.closest("[data-board]");
      if (board && e.key.startsWith("Arrow")) { byKeyboard = true; return; }
      if (e.key === "Enter") {
        if (el?.closest("button, a, [role=radio], [role=slider]")) return;
        if (board && byKeyboard) return;
        releaseBoard();
      }
      if (el?.closest("[role=slider], [role=radiogroup]") && e.key.startsWith("Arrow")) return;
      const run = latest.current[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!run) return;
      e.preventDefault();
      if (e.key === "Enter") e.stopPropagation();
      run();
    };
    addEventListener("keydown", onKey, true);
    addEventListener("pointerdown", onPointer, true);
    return () => { removeEventListener("keydown", onKey, true); removeEventListener("pointerdown", onPointer, true); };
  }, []);
}

/** True once a wait has lasted long enough to be worth showing. */
export function useLate(waiting: boolean, ms = 150): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) { setLate(false); return; }
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [waiting, ms]);
  return waiting && late;
}
