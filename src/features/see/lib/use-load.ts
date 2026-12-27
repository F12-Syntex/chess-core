"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Reads something once. `error` is a sentence that can be shown as it is. */
export function useLoad<T>(read: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  const [tries, setTries] = useState(0);
  const latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    let live = true;
    latest.current().then(
      (data) => { if (live) setState({ key, data }); },
      () => { if (live) setState({ key, error: "The positions could not be read from disk." }); },
    );
    return () => { live = false; };
  }, [key, tries]);
  const retry = useCallback(() => { setState({ key }); setTries((n) => n + 1); }, [key]);
  return { ...(state.key === key ? state : { key } as typeof state), retry };
}

/** True once something has taken long enough to deserve a placeholder. */
export function useLate(ms = 150) {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), ms); return () => clearTimeout(t); }, [ms]);
  return late;
}
