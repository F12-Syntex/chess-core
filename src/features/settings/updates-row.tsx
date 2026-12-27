"use client";
import { useEffect, useState } from "react";
import { getDesktop, type UpdateState } from "@/platform/desktop";
import { Row, Switch } from "@/ui/kit";

export function updateWords({ status, version, percent }: UpdateState): string {
  switch (status) {
    case "unsupported": return "This copy does not update itself.";
    case "off": return "Off. New versions have to be installed by hand.";
    case "checking": return "Looking for a new version.";
    case "downloading": return `Downloading ${version ?? "a new version"}${percent ? `, ${percent}%` : ""}.`;
    case "ready": return `${version ?? "A new version"} is ready. It installs when you close the app.`;
    case "failed": return "Could not look for a new version. It tries again later.";
    case "idle": return "New versions arrive on their own and install when you close the app.";
  }
}

export function UpdatesRow() {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => getDesktop().onUpdate(setState), []);
  if (!state || !getDesktop().isDesktop) return null;
  return (
    <Row title="Updates" detail={<span role="status">{updateWords(state)}</span>} trail={state.status !== "unsupported" &&
      <Switch label="Updates" checked={state.status !== "off"} onCheckedChange={(on) => getDesktop().setAutoUpdate(on)} />
    } />
  );
}
