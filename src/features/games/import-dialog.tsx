"use client";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Color } from "@/core/types";
import { cn } from "@/lib/utils";
import { addGames } from "@/platform/db";
import { getDesktop } from "@/platform/desktop";
import { useSettings } from "@/platform/hooks";
import { Button, Dialog, Segmented, Switch } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { plural } from "../play/words";
import { readPgn, toRecords, unsettled, type ReadPgn } from "./import-games";

type Rest = Color | "skip";
interface Outcome { added: number; already: number; errors: string[]; firstId: string | null }

/** Paste or choose a file, say who you are when the names do not, done. */
export function ImportDialog({ open, onClose, dropped }: { open: boolean; onClose: () => void; dropped: string | null }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Import games">
      {open && <Flow key={dropped ?? ""} initial={dropped} onClose={onClose} />}
    </Dialog>
  );
}

function Flow({ initial, onClose }: { initial: string | null; onClose: () => void }) {
  const router = useRouter();
  const { settings, ready, save } = useSettings();
  const [text, setText] = useState(initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<ReadPgn | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [rest, setRest] = useState<Rest>("w");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const store = async (pgn: ReadPgn, who: string, others: Rest) => {
    setBusy(true);
    try {
      const records = toRecords(pgn.games, who, others === "skip" ? null : others);
      const added = await addGames(records);
      setOutcome({ added, already: records.length - added, errors: pgn.errors, firstId: records.length === 1 ? records[0].id : null });
    } catch {
      setRead(null);
      setError("The games could not be saved. Try again.");
    }
    setBusy(false);
  };

  const take = (source: string) => {
    setError(null);
    if (!source.trim()) { setError("Paste a PGN first, or choose a file."); return; }
    const pgn = readPgn(source);
    if (!pgn.games.length) { setError(pgn.errors[0] ?? "No games found in that text."); return; }
    const own = settings.displayName;
    if (own && !unsettled(pgn.games, own).length) { void store(pgn, own, "skip"); return; }
    const top = pgn.names.find((n) => n.name.toLowerCase() === own.toLowerCase()) ?? (pgn.names[0]?.count > 1 ? pgn.names[0] : undefined);
    setName(top?.name ?? null);
    setRest(pgn.names.length && pgn.games.length > 1 ? "skip" : "w");
    setRead(pgn);
  };

  // A dropped file is read at once.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!initial || !ready || started) return;
    setStarted(true);
    take(initial);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, ready, started]);

  const choose = async () => {
    try {
      const file = await getDesktop().openPgn();
      if (file !== null) { setText(file.length < 20000 ? file : ""); take(file); }
    } catch { setError("That file could not be opened."); }
  };

  if (outcome) return <Done outcome={outcome} onClose={onClose} onReview={(id) => router.push(`/games/review/?id=${encodeURIComponent(id)}`)} />;
  if (read) {
    return (
      <WhoAreYou
        read={read} name={name} onName={setName} rest={rest} onRest={setRest} busy={busy}
        remember={settings.displayName ? null : remember} onRemember={setRemember}
        onBack={() => setRead(null)}
        onImport={() => {
          if (name && !settings.displayName && remember) void save({ displayName: name }).catch(() => {});
          void store(read, name ?? "", rest);
        }}
      />
    );
  }
  return (
    <motion.div {...rise}>
      <textarea
        autoFocus value={text} onChange={(e) => { setText(e.target.value); setError(null); }} rows={9} spellCheck={false} aria-label="PGN" aria-invalid={!!error}
        placeholder="Paste a PGN here, or drop a file anywhere in the window. Several games at once are fine."
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); take(text); } }}
        className="block w-full resize-none rounded-[12px] bg-well px-3.5 py-3 text-small shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus-visible:shadow-[inset_0_0_0_1.5px_var(--ink)] focus-visible:outline-none"
      />
      <p role="alert" className="mt-2 min-h-5 text-small text-ink-2">{error}</p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="quiet" onClick={() => void choose()}>Choose a file</Button>
        <Button variant="primary" onClick={() => take(text)} disabled={busy}>Import</Button>
      </div>
    </motion.div>
  );
}

function WhoAreYou({ read, name, onName, rest, onRest, remember, onRemember, onBack, onImport, busy }: {
  read: ReadPgn; name: string | null; onName: (n: string | null) => void; rest: Rest; onRest: (r: Rest) => void;
  remember: boolean | null; onRemember: (b: boolean) => void; onBack: () => void; onImport: () => void; busy: boolean;
}) {
  const open = useMemo(() => unsettled(read.games, name ?? ""), [read, name]);
  const many = read.games.length > 1;
  const nameless = !read.names.length;
  const side = <Segmented
    label="Your side" className="w-full" value={rest} onChange={onRest}
    options={[{ value: "w", label: "White" }, { value: "b", label: "Black" }, ...(many ? [{ value: "skip" as const, label: "Leave them out" }] : [])]}
  />;
  const nothing = open.length === read.games.length && (nameless ? rest === "skip" : !name);
  return (
    <motion.div {...rise}>
      {nameless ? (
        <><h3 className="mb-3 text-head">Which side did you have?</h3>{side}</>
      ) : (
        <>
          <h3 className="text-head">Which player are you?</h3>
          <div role="radiogroup" aria-label="Which player are you?" className="-mx-3 mt-2 max-h-[228px] overflow-y-auto">
            {read.names.slice(0, 40).map((n) => (
              <button key={n.name} type="button" role="radio" aria-checked={n.name === name} onClick={() => onName(n.name)}
                className="flex h-[38px] w-full items-center gap-3 rounded-[10px] px-3 text-left transition-colors duration-150 hover:bg-hover">
                <span className={cn("grid size-[18px] shrink-0 place-items-center rounded-full", n.name === name ? "bg-ink" : "shadow-[inset_0_0_0_1.75px_var(--ink-4)]")}>{n.name === name && <span className="size-[7px] rounded-full bg-on-ink" />}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{n.name}</span>
                {many && <span className="tnum text-small text-ink-3">{plural(n.count, "game")}</span>}
              </button>
            ))}
          </div>
          {name && open.length > 0 && (
            <div className="mt-5">
              <p className="mb-2.5 text-body text-ink-2">{open.length === 1 ? "One game does" : `${open.length} games do`} not have that name. Which side was yours there?</p>
              {side}
            </div>
          )}
          {name && remember !== null && (
            <label className="mt-5 flex items-center justify-between gap-4 text-body">Use this name next time<Switch label="Use this name next time" checked={remember} onCheckedChange={onRemember} /></label>
          )}
        </>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="quiet" onClick={onBack}>Back</Button>
        <Button variant="primary" onClick={onImport} disabled={busy || nothing}>{many ? `Import ${read.games.length - (rest === "skip" ? open.length : 0)} games` : "Import"}</Button>
      </div>
    </motion.div>
  );
}

function Done({ outcome, onClose, onReview }: { outcome: Outcome; onClose: () => void; onReview: (id: string) => void }) {
  const { added, already, errors, firstId } = outcome;
  return (
    <motion.div {...rise} aria-live="polite">
      <p className="text-body">
        {added > 0 ? `${plural(added, "game")} added.` : "Nothing new was added."}
        {already > 0 && ` ${already === 1 ? "One was" : `${already} were`} here already.`}
      </p>
      {errors.length > 0 && (
        <div className="mt-4">
          <p className="text-body text-ink-2">{errors.length === 1 ? "One game could not be read." : `${errors.length} games could not be read.`}</p>
          <ul data-selectable className="mt-1 max-h-[160px] overflow-y-auto text-small text-ink-2">{errors.slice(0, 50).map((e) => <li key={e} className="py-0.5">{e}</li>)}</ul>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        {firstId
          ? <><Button variant="quiet" onClick={onClose}>Close</Button><Button variant="primary" autoFocus onClick={() => onReview(firstId)}>Review it</Button></>
          : <Button variant="primary" autoFocus onClick={onClose}>Done</Button>}
      </div>
    </motion.div>
  );
}
