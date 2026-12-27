import type { LensId } from "@/core/types";

/** Lens glyphs. Each one is a tiny picture of what the lens shows. */
const PATHS: Record<LensId, React.ReactNode> = {
  control: <><path d="M3 15.5c2.5-5 5-5 7.500-2s5 3 6.500-1.500" /><path d="M3 11c2.500-5 5-5.500 7.500-2.500S15 11.500 17 7" /><path d="M5.500 6.500C7 4 9 3.500 11 5" /></>,
  loose: <><circle cx="10" cy="10" r="2.700" fill="currentColor" stroke="none" /><circle cx="10" cy="10" r="7" strokeDasharray="2.600 3.200" /></>,
  tension: <><path d="M3.500 6.500h8.500M9.500 4 12 6.500 9.500 9" /><path d="M16.500 13.500H8M10.500 11 8 13.500l2.500 2.500" /></>,
  lines: <><path d="M3.500 16.500 11 9" /><path d="M13 7l3.500-3.500" strokeDasharray="0.100 3" strokeWidth={2.400} /><circle cx="12" cy="8" r="1.500" fill="currentColor" stroke="none" /></>,
  holes: <><rect x="3.500" y="3.500" width="13" height="13" rx="3.500" /><rect x="7.500" y="7.500" width="5" height="5" rx="1.500" fill="currentColor" stroke="none" /></>,
  king: <><path d="M10 3v5M7.700 5.200h4.600" /><path d="M5 16.500 4 10.800 7 8.500h6l3 2.300-1 5.700z" /></>,
  skeleton: <><circle cx="4.500" cy="13.500" r="1.900" fill="currentColor" stroke="none" /><circle cx="10" cy="8" r="1.900" fill="currentColor" stroke="none" /><circle cx="15.500" cy="13.500" r="1.900" fill="currentColor" stroke="none" /><path d="M5.800 12.200 8.700 9.300M11.300 9.300l2.900 2.900" /></>,
};

export function LensIcon({ id, size = 20 }: { id: LensId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[id]}
    </svg>
  );
}
