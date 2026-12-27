"use client";
import { useEffect } from "react";
import { create } from "zustand";

interface TitleState {
  title: string | null;
  /** 0..1. Draws a quiet progress line in the title bar. */
  progress: number | null;
  set: (s: { title: string | null; progress?: number | null }) => void;
}
export const useTitleStore = create<TitleState>((set) => ({
  title: null, progress: null,
  set: ({ title, progress = null }) => set({ title, progress }),
}));

/** Screens call this to name themselves in the title bar and show how far a set has come. */
export function useWindowTitle(title: string, progress: number | null = null) {
  const set = useTitleStore((s) => s.set);
  useEffect(() => { set({ title, progress }); document.title = `${title} · Chess Core`; }, [title, progress, set]);
  useEffect(() => () => set({ title: null }), [set]);
}
