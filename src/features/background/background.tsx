"use client";
import { useAutoBackup } from "@/platform/automation";

/** Everything the app does on its own. Mounted once, beside the pages, so it goes on while they change. */
export function Background() {
  useAutoBackup();
  return null;
}
