import { LENSES } from "@/core/vision";
import type { DockItem } from "./lens-dock";
import { LensIcon } from "./lens-icons";

/** The seven lenses, ready for a dock. */
export const LENS_ITEMS: DockItem[] = LENSES.map((l) => ({ id: l.id, name: l.name, hint: l.question, key: l.key, icon: <LensIcon id={l.id} /> }));
