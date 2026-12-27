"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { loadPackIndex, type PackSource } from "@/core/pack";
import type { Settings } from "@/core/types";
import { parseBackup } from "@/platform/backup";
import { exportAll, importAll, resetAll } from "@/platform/db";
import { getDesktop } from "@/platform/desktop";
import { useSettings } from "@/platform/hooks";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, Dialog, List, Page, PageHeader, Row, Section, Segmented, Slider, Switch } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { GamesSection } from "./games-section";
import { UpdatesRow } from "./updates-row";

const PREVIEW = "r1bq1rk1/ppp2ppp/2n2n2/3p4/1b1P4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8";

const DEPTHS = [
  { value: "quick", label: "Quick", depth: 12, detail: "Answers at once. Finds what a club player would miss." },
  { value: "normal", label: "Normal", depth: 16, detail: "A moment per move. Right for most reviews." },
  { value: "deep", label: "Deep", depth: 20, detail: "A few seconds per move. Better in quiet positions." },
] as const;
const TODAY_LOOK = { focus: "Only what to do now.", plan: "The whole session, step by step.", overview: "The next step, what follows, and your biggest recent mistake." } as const;
type Depth = (typeof DEPTHS)[number]["value"];
const depthOf = (n: number) => DEPTHS.reduce((a, d) => (Math.abs(d.depth - n) < Math.abs(a.depth - n) ? d : a));

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Nothing was changed.");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function SettingsScreen() {
  useWindowTitle("Settings");
  const { settings, ready, save } = useSettings();
  if (!ready) return null;
  const set = (patch: Partial<Settings>) => void save(patch);
  const depth = depthOf(settings.engineDepth);
  return (
    <Page width={720}>
      <PageHeader title="Settings" />

      <Section title="Look and sound" className="mb-12">
        <div className="flex items-start gap-10">
          <List className="min-w-0 flex-1">
            <Row title="Theme" trail={
              <Segmented size="sm" label="Theme" value={settings.theme} onChange={(theme) => set({ theme })}
                options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
            } />
            <Row title="Pieces" trail={
              <Segmented size="sm" label="Pieces" value={settings.pieceSet} onChange={(pieceSet) => set({ pieceSet })}
                options={[{ value: "cut", label: "Cut" }, { value: "classic", label: "Classic" }]} />
            } />
            <Row title="Today screen" detail={TODAY_LOOK[settings.todayLook]} trail={
              <Segmented size="sm" label="Today screen" value={settings.todayLook} onChange={(todayLook) => set({ todayLook })}
                options={[{ value: "focus", label: "One step" }, { value: "plan", label: "Plan" }, { value: "overview", label: "Overview" }]} />
            } />
            <Row title="Tactics screen" trail={
              <Segmented size="sm" label="Tactics screen" value={settings.tacticsLook} onChange={(tacticsLook) => set({ tacticsLook })}
                options={[{ value: "list", label: "List" }, { value: "pictures", label: "Pictures" }]} />
            } />
            <Row title="Coordinates" trail={<Switch label="Coordinates" checked={settings.showCoordinates} onCheckedChange={(showCoordinates) => set({ showCoordinates })} />} />
            <Row title="Reduce motion" detail="Pieces and pages change without gliding." trail={<Switch label="Reduce motion" checked={settings.reducedMotion} onCheckedChange={(reducedMotion) => set({ reducedMotion })} />} />
            <Row title="Sound" detail="Soft knocks for moves, a tone for answers." trail={
              <Switch label="Sound" checked={settings.sound} onCheckedChange={(sound) => void save({ sound }).then(() => playSound("move"))} />
            } />
          </List>
          <div className="@container mt-3 w-[248px] shrink-0"><Board fen={PREVIEW} label="Preview of the board" /></div>
        </div>
      </Section>

      <Section title="Training" className="mb-12">
        <List>
          <Row title="Session length" detail="Counts from the next session." trail={
            <Segmented size="sm" label="Session length" value={String(settings.sessionMinutes) as "10" | "20" | "30"}
              onChange={(v) => set({ sessionMinutes: Number(v) as Settings["sessionMinutes"] })}
              options={[{ value: "10", label: "10 min" }, { value: "20", label: "20 min" }, { value: "30", label: "30 min" }]} />
          } />
          <Level rating={settings.rating} onSave={(rating) => set({ rating })} />
          <Row title="Look again" detail="In a game, pause before a move that gives a lot away and name the view that helps." trail={
            <Switch label="Look again" checked={settings.lookAgain} onCheckedChange={(lookAgain) => set({ lookAgain })} />
          } />
          <Row title="Engine" detail={depth.detail} trail={
            <Segmented<Depth> size="sm" label="Engine" value={depth.value} options={[...DEPTHS]} onChange={(v) => set({ engineDepth: DEPTHS.find((d) => d.value === v)!.depth })} />
          } />
        </List>
      </Section>

      <GamesSection settings={settings} set={set} />
      <Data />
      <About />
    </Page>
  );
}

function Level({ rating, onSave }: { rating: number; onSave: (n: number) => void }) {
  const [value, setValue] = useState(rating);
  useEffect(() => setValue(rating), [rating]);
  return (
    <Row title="Level" detail="Chooses positions and opponents. Moves a little after each session." trail={
      <span className="flex w-[264px] shrink-0 items-center gap-4">
        <Slider label="Level" min={400} max={2800} step={10} value={[value]} valueText={`About ${value}`} onValueChange={([v]) => setValue(v)} onValueCommit={([v]) => onSave(v)} />
        <span className="tnum w-10 text-right font-semibold">{value}</span>
      </span>
    } />
  );
}

/* ---------------------------------------------------------------- data */

function Data() {
  const router = useRouter();
  const [note, setNote] = useState<{ row: "export" | "import"; text: string; bad?: boolean } | null>(null);
  const [incoming, setIncoming] = useState<{ json: string; text: string } | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const exportData = async () => {
    try {
      if (await getDesktop().exportData(await exportAll())) setNote({ row: "export", text: "Saved." });
    } catch (e) { setNote({ row: "export", text: message(e), bad: true }); }
  };
  const chooseFile = async () => {
    setNote(null);
    try {
      const json = await getDesktop().importData();
      if (json === null) return;
      const b = parseBackup(json);
      const day = b.exportedAt ? ` from ${new Date(b.exportedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : "";
      setIncoming({ json, text: `The backup${day} holds ${count(b.attempts.length, "answer")}, ${count(b.games.length, "game")} and ${count(b.sessions.length, "session")}. Everything here now will be replaced.` });
    } catch (e) { setNote({ row: "import", text: message(e), bad: true }); }
  };
  const importData = async () => {
    try {
      await importAll(incoming!.json);
      setNote({ row: "import", text: "The backup is in place." });
    } catch (e) { setNote({ row: "import", text: message(e), bad: true }); }
    setIncoming(null);
  };
  const reset = async () => {
    try {
      await resetAll();
      router.push("/");
    } catch (e) { setResetError(message(e)); }
  };
  const detail = (row: "export" | "import", text: string) =>
    note?.row === row ? <span role="status" className={note.bad ? "text-bad-text" : undefined}>{note.text}</span> : text;

  return (
    <Section title="Your data" className="mb-12">
      <p className="-mt-2 mb-2 text-ink-2">Everything stays on this computer. A backup is one file, and the app keeps one from each of the last seven days.</p>
      <List>
        <Row title="Export" detail={detail("export", "Answers, games, sessions and settings.")} trail={<Button size="sm" onClick={() => void exportData()}>Export</Button>} />
        <Row title="Import" detail={detail("import", "Puts a backup in the place of what is here.")} trail={<Button size="sm" onClick={() => void chooseFile()}>Import</Button>} />
        <Row title="Reset" detail="Forgets everything and starts again from the first screen." trail={<Button size="sm" variant="danger" className="-mr-3" onClick={() => { setResetError(null); setResetting(true); }}>Reset</Button>} />
      </List>
      <Dialog
        open={!!incoming} onOpenChange={(o) => !o && setIncoming(null)} title="Replace everything with this backup?" description={incoming?.text}
        footer={<><Button onClick={() => setIncoming(null)}>Cancel</Button><Button variant="primary" onClick={() => void importData()}>Replace</Button></>}
      />
      <Dialog
        open={resetting} onOpenChange={setResetting} title="Reset everything?"
        description="Your answers, games, sessions and settings will be deleted from this computer. This cannot be undone. Export a backup first if you may want them back."
        footer={<><Button onClick={() => setResetting(false)}>Cancel</Button><Button variant="danger" onClick={() => void reset()}>Reset everything</Button></>}
      >
        {resetError && <p role="alert" className="text-bad-text">{resetError}</p>}
      </Dialog>
    </Section>
  );
}

/* --------------------------------------------------------------- about */

const CODE: { name: string; text: string; url: string }[] = [
  { name: "Stockfish", text: "The engine behind reviews and opponents. GPL-3.0.", url: "https://github.com/official-stockfish/Stockfish" },
];

function About() {
  const [sources, setSources] = useState<PackSource[] | null>();
  const [version, setVersion] = useState("");
  useEffect(() => {
    let live = true;
    setVersion(getDesktop().version);
    loadPackIndex().then((i) => live && setSources(i.sources), () => live && setSources(null));
    return () => { live = false; };
  }, []);
  return (
    <Section title="About" className="mb-0">
      <p className="-mt-2 mb-2 max-w-[60ch] text-ink-2">
        Chess Core{version && ` ${version}`} is free software under the GNU General Public Licence, version 3 or later. It works without a connection.
      </p>
      <List>
        <UpdatesRow />
        {CODE.map((c) => <Row key={c.name} title={c.name} detail={c.text} trail={<External last url={c.url}>Website</External>} />)}
        {sources?.map((s) => (
          <Row key={s.name + s.url} title={s.name} detail={`${s.usedFor.replace(/\.$/, "")}. ${s.attribution}`}
            trail={<span className="flex shrink-0 gap-1"><External url={s.licenceUrl}>{s.licence}</External><External last url={s.url}>Website</External></span>} />
        ))}
      </List>
      {sources === null && <p className="mt-2 text-small text-ink-2">The list of position sources could not be read. Restart the app to try again.</p>}
    </Section>
  );
}

/** Opens in the browser. If the desktop shell refuses, the address is shown so it can be copied. */
function External({ url, last, children }: { url: string; last?: boolean; children: React.ReactNode }) {
  const [refused, setRefused] = useState(false);
  if (refused) return <span data-selectable className="text-small text-ink-2">{url.replace("https://", "")}</span>;
  return <Button size="sm" variant="quiet" className={last ? "-mr-3" : undefined} onClick={() => void getDesktop().openExternal(url).then((ok) => setRefused(!ok), () => setRefused(true))}>{children}</Button>;
}
