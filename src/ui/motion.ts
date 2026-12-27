/** One set of timings for the whole app. */
export const spring = { type: "spring", stiffness: 460, damping: 40, mass: 0.8 } as const;
export const springSoft = { type: "spring", stiffness: 260, damping: 32, mass: 0.9 } as const;
export const easeOut = [0.22, 1, 0.36, 1] as const;
export const fade = { duration: 0.18, ease: easeOut } as const;
export const rise = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.28, ease: easeOut },
} as const;
