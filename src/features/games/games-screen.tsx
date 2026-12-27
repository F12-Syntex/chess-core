"use client";
import { TrashSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { GameRecord } from "@/core/types";
import { getLens } from "@/core/vision";
import { deleteGame } from "@/platform/db";
import { useGames } from "@/platform/hooks";
import { Button, Dialog, Empty, IconButton, LensIcon, List, Page, PageHeader, Skeleton } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useKeys, useLate } from "../play/use-keys";
import { ImportDialog } from "./import-dialog";
import { detailOf, lensCounts, opponentOf, outcomeOf } from "./words";

const STEP = 40;

export function GamesScreen() {
  const router = useRouter();
  const asked = useSearchParams().get("import") === "1";
  const games = useGames();
  const late = useLate(games === undefined);
  const [importing, setImporting] = useState(false);
  const [dropped, setDropped] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [limit, setLimit] = useState(STEP);
  const [removing, setRemoving] = useState<GameRecord | null>(null);
  useWindowTitle("Games");

  const open = importing || asked;
  const close = () => { setImporting(false); setDropped(null); if (asked) router.replace("/games/"); };
  useKeys({ Enter: !open && games && (() => setImporting(true)) });

  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files") || !!e.dataTransfer?.types.includes("text/plain");
    const enter = (e: DragEvent) => { if (files(e)) { depth++; setOver(true); } };
    const leave = (e: DragEvent) => { if (files(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const move = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const list = [...(e.dataTransfer?.files ?? [])];
      const plain = e.dataTransfer?.getData("text/plain") ?? "";
      void Promise.all(list.map((f) => f.text())).then((texts) => {
        const text = texts.join("\n\n") || plain;
        setDropped(text.trim() ? text : null);
        setImporting(true);
      }, () => setImporting(true));
    };
    addEventListener("dragenter", enter); addEventListener("dragleave", leave); addEventListener("dragover", move); addEventListener("drop", drop);
    return () => { removeEventListener("dragenter", enter); removeEventListener("dragleave", leave); removeEventListener("dragover", move); removeEventListener("drop", drop); };
  }, []);

  const counts = lensCounts(games ?? []);
  const turns = counts.reduce((n, c) => n + c.n, 0);
  const lead = turns >= 3
    ? `${counts[0].n} of your ${turns} turning points would have shown in the ${getLens(counts[0].lens).name.toLowerCase()} lens.`
    : "Your own mistakes are the best training there is. Review a game and they come back as exercises.";

  return (
    <Page>
      <PageHeader
        title="Games" lead={lead}
        action={games && games.length > 0 && <Button variant="primary" onClick={() => setImporting(true)}>Import games</Button>}
      />
      {games === undefined && late && <div className="flex flex-col gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[52px]" />)}</div>}
      {games?.length === 0 && (
        <Empty title="No games yet" action={<div className="flex gap-2"><Button variant="primary" onClick={() => setImporting(true)}>Import games</Button><Button onClick={() => router.push("/play/")}>Play one</Button></div>}>
          Bring in a PGN from anywhere you play, or play Stockfish here. Give your Lichess or Chess.com name in Settings and games arrive on their own.
        </Empty>
      )}
      {games && games.length > 0 && (
        <>
          <List>{games.slice(0, limit).map((g) => <GameRow key={g.id} game={g} onDelete={() => setRemoving(g)} />)}</List>
          {games.length > limit && <div className="mt-5"><Button variant="quiet" onClick={() => setLimit(limit + STEP)}>Show more</Button></div>}
        </>
      )}
      {over && !open && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-sheet/85">
          <p className="text-title">Drop to import</p>
        </div>
      )}
      <ImportDialog open={open} onClose={close} dropped={dropped} />
      <DeleteDialog game={removing} onClose={() => setRemoving(null)} />
    </Page>
  );
}

function GameRow({ game: g, onDelete }: { game: GameRecord; onDelete: () => void }) {
  const counts = lensCounts([g]);
  return (
    <li className="group relative flex items-center rounded-[12px] transition-colors duration-150 hover:bg-hover">
      <Link href={`/games/review/?id=${encodeURIComponent(g.id)}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-[12px] py-3 pl-3">
        <span className="w-[82px] shrink-0 text-ink-2">{outcomeOf(g)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{opponentOf(g)}</span>
          <span className="mt-0.5 block truncate text-small text-ink-2">{detailOf(g)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-4 text-ink-2">
          {counts.map(({ lens, n }) => (
            <span key={lens} title={`${n} in the ${getLens(lens).name.toLowerCase()} lens`} className="tnum flex items-center gap-1.5 text-small">
              <LensIcon id={lens} size={18} /><span aria-hidden>{n}</span><span className="sr-only">{n} in the {getLens(lens).name.toLowerCase()} lens</span>
            </span>
          ))}
        </span>
      </Link>
      <IconButton label={`Delete the game against ${opponentOf(g)}`} size={32} onClick={onDelete} className="mx-2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"><TrashSimple size={16} /></IconButton>
    </li>
  );
}

export function DeleteDialog({ game, onClose, onDeleted }: { game: GameRecord | null; onClose: () => void; onDeleted?: () => void }) {
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    if (!game) return;
    try { await deleteGame(game.id); onClose(); onDeleted?.(); } catch { setFailed(true); }
  };
  return (
    <Dialog
      open={!!game} onOpenChange={(o) => { if (!o) { setFailed(false); onClose(); } }} title="Delete this game?"
      description={failed ? "It could not be deleted. Try again." : `The game against ${game ? opponentOf(game) : ""} and its review will be gone. What you practised stays.`}
      footer={<><Button variant="quiet" onClick={onClose}>Keep it</Button><Button variant="danger" onClick={() => void remove()}>Delete</Button></>}
    />
  );
}
