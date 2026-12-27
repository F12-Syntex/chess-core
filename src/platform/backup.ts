/** Settings defaults, and checking of everything that comes from outside. Pure. */
import type {
  Attempt,
  GameRecord,
  SessionPlan,
  Settings,
  SkillCard,
  SkillKey,
} from "@/core/types";

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  rating: 1250,
  sound: true,
  sessionMinutes: 20,
  pieceSet: "cut",
  todayLook: "focus",
  tacticsLook: "pictures",
  showCoordinates: true,
  engineDepth: 16,
  lookAgain: true,
  reducedMotion: false,
  onboarded: false,
  displayName: "",
  lichess: "",
  chesscom: "",
  autoReview: true,
};

/** One day's session: the plan, and how far it got. */
export interface SessionRecord {
  /** YYYY-MM-DD, local. One per day. */
  date: string;
  plan: SessionPlan;
  /** Indexes into plan.steps that are finished. */
  done: number[];
  startedAt: number;
  finishedAt?: number;
}

export interface Backup {
  format: "chess-core";
  version: 1;
  exportedAt: number;
  settings: Settings;
  attempts: Attempt[];
  cards: SkillCard[];
  games: GameRecord[];
  sessions: SessionRecord[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const oneOf = <T>(v: unknown, options: readonly T[]): v is T => options.includes(v as T);
const listOf = (v: unknown, test: (x: unknown) => boolean) => Array.isArray(v) && v.every(test);

/** Keeps valid fields and fills the rest with defaults, so old or edited data never breaks the app. */
export function cleanSettings(value: unknown): Settings {
  const v = isObj(value) ? value : {};
  const d = DEFAULT_SETTINGS;
  const bool = (key: keyof Settings) => (isBool(v[key]) ? v[key] : d[key]) as boolean;
  const within = (n: unknown, lo: number, hi: number, fallback: number) =>
    isNum(n) ? Math.round(Math.max(lo, Math.min(hi, n))) : fallback;
  return {
    theme: oneOf(v.theme, ["light", "dark", "system"] as const) ? v.theme : d.theme,
    rating: within(v.rating, 100, 3200, d.rating),
    sound: bool("sound"),
    sessionMinutes: oneOf(v.sessionMinutes, [10, 20, 30] as const) ? v.sessionMinutes : d.sessionMinutes,
    pieceSet: oneOf(v.pieceSet, ["cut", "classic"] as const) ? v.pieceSet : d.pieceSet,
    todayLook: oneOf(v.todayLook, ["focus", "plan", "overview"] as const) ? v.todayLook : d.todayLook,
    tacticsLook: oneOf(v.tacticsLook, ["list", "pictures"] as const) ? v.tacticsLook : d.tacticsLook,
    showCoordinates: bool("showCoordinates"),
    engineDepth: within(v.engineDepth, 6, 30, d.engineDepth),
    lookAgain: bool("lookAgain"),
    reducedMotion: bool("reducedMotion"),
    onboarded: bool("onboarded"),
    displayName: isStr(v.displayName) ? v.displayName.slice(0, 80) : d.displayName,
    lichess: isStr(v.lichess) ? v.lichess.trim().slice(0, 40) : d.lichess,
    chesscom: isStr(v.chesscom) ? v.chesscom.trim().slice(0, 40) : d.chesscom,
    autoReview: bool("autoReview"),
  };
}

const isSkillKey = (v: unknown): v is SkillKey =>
  isStr(v) && /^(motif:[a-z-]+:[0-4]|sight:[a-z-]+|structure:[a-z0-9-]+)$/.test(v);

function isAttempt(v: unknown): v is Attempt {
  return (
    isObj(v) &&
    isNum(v.at) &&
    isSkillKey(v.skill) &&
    isStr(v.itemId) &&
    oneOf(v.mode, ["ladder", "judge", "mixed", "sight", "structure", "game"]) &&
    isBool(v.correct) &&
    isNum(v.score) &&
    isNum(v.ms) &&
    isBool(v.assisted)
  );
}

function isCard(v: unknown): v is SkillCard {
  return (
    isObj(v) &&
    isSkillKey(v.key) &&
    isNum(v.due) &&
    listOf(v.seen, isStr) &&
    isObj(v.fsrs) &&
    ["due", "stability", "difficulty", "reps", "lapses", "state"].every((k) =>
      isNum((v.fsrs as Obj)[k]),
    )
  );
}

function isGame(v: unknown): v is GameRecord {
  return (
    isObj(v) &&
    isStr(v.id) &&
    v.id !== "" &&
    isNum(v.createdAt) &&
    oneOf(v.source, ["played", "imported", "playout"]) &&
    isStr(v.pgn) &&
    isStr(v.white) &&
    isStr(v.black) &&
    oneOf(v.userColor, ["w", "b"]) &&
    oneOf(v.result, ["1-0", "0-1", "1/2-1/2", "*"]) &&
    (v.review === undefined ||
      (isObj(v.review) &&
        listOf(v.review.moves, isObj) &&
        listOf(v.review.moments, isObj) &&
        isObj(v.review.accuracy) &&
        isNum(v.review.accuracy.w) &&
        isNum(v.review.accuracy.b)))
  );
}

function isSession(v: unknown): v is SessionRecord {
  return (
    isObj(v) &&
    isStr(v.date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(v.date) &&
    isObj(v.plan) &&
    listOf(v.plan.steps, (s) => isObj(s) && isStr(s.kind)) &&
    listOf(v.done, isNum) &&
    isNum(v.startedAt) &&
    (v.finishedAt === undefined || isNum(v.finishedAt))
  );
}

/** Reads a backup file. Throws a plain sentence the interface can show as it is. */
export function parseBackup(json: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("That file is not a Chess Core backup.");
  }
  if (!isObj(raw) || raw.format !== "chess-core") {
    throw new Error("That file is not a Chess Core backup.");
  }
  if (raw.version !== 1) {
    throw new Error("This backup was made by a newer version of Chess Core. Update the app first.");
  }
  const rows = <T>(key: string, name: string, test: (v: unknown) => v is T): T[] => {
    const list = raw[key];
    if (!Array.isArray(list) || !list.every(test)) {
      throw new Error(`The ${name} in this backup are damaged. Nothing was changed.`);
    }
    return list;
  };
  return {
    format: "chess-core",
    version: 1,
    exportedAt: isNum(raw.exportedAt) ? raw.exportedAt : 0,
    settings: cleanSettings(raw.settings),
    attempts: rows("attempts", "answers", isAttempt),
    cards: rows("cards", "skills", isCard),
    games: rows("games", "games", isGame),
    sessions: rows("sessions", "sessions", isSession),
  };
}
