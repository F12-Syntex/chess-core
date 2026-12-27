/** Remembers where the window was. The clamping is pure so it can be unit tested. */
import fs from "node:fs";
import path from "node:path";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_WIDTH = 1080;
export const MIN_HEIGHT = 720;
const DEFAULT_WIDTH = 1360;
const DEFAULT_HEIGHT = 880;

/** Fits saved bounds into a display that still exists. `areas` are work areas, primary first. */
export function fitBounds(saved: Partial<Rect> | undefined, areas: Rect[]): Rect {
  const primary = areas[0] ?? { x: 0, y: 0, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const placed = saved && finite(saved.x) && finite(saved.y);
  const want = {
    width: Math.round(finite(saved?.width) ? saved.width : DEFAULT_WIDTH),
    height: Math.round(finite(saved?.height) ? saved.height : DEFAULT_HEIGHT),
  };

  let area = primary;
  let best = 0;
  if (placed) {
    for (const a of areas) {
      const w = Math.min(saved.x! + want.width, a.x + a.width) - Math.max(saved.x!, a.x);
      const h = Math.min(saved.y! + want.height, a.y + a.height) - Math.max(saved.y!, a.y);
      const overlap = Math.max(0, w) * Math.max(0, h);
      if (overlap > best) {
        best = overlap;
        area = a;
      }
    }
  }

  const width = Math.max(MIN_WIDTH, Math.min(want.width, area.width));
  const height = Math.max(MIN_HEIGHT, Math.min(want.height, area.height));
  if (!placed || best === 0) {
    return {
      x: Math.round(area.x + Math.max(0, (area.width - width) / 2)),
      y: Math.round(area.y + Math.max(0, (area.height - height) / 2)),
      width,
      height,
    };
  }
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  return {
    x: Math.round(clamp(saved.x!, area.x, area.x + area.width - width)),
    y: Math.round(clamp(saved.y!, area.y, area.y + area.height - height)),
    width,
    height,
  };
}

/** A small JSON file that survives being missing, broken or half written. */
export class JsonFile<T extends object> {
  constructor(private readonly file: string) {}

  read(): Partial<T> {
    try {
      const value: unknown = JSON.parse(fs.readFileSync(this.file, "utf8"));
      return value && typeof value === "object" ? (value as Partial<T>) : {};
    } catch {
      return {};
    }
  }

  write(value: T): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(value));
      fs.renameSync(temp, this.file);
    } catch (error) {
      console.error("Could not save window state", error);
    }
  }
}
