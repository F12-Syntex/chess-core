/**
 * The bridge between the renderer and the desktop shell.
 * `getDesktop()` always returns something usable: in a plain browser it falls back
 * to downloads and file pickers, and `isDesktop` is false.
 */

/**
 * Who draws the window buttons.
 * - native-overlay (Windows): the system draws minimise, maximise and close in the top right,
 *   over our title bar, in our colours. This is what keeps the Windows 11 snap layout flyout.
 *   Draw nothing, and stay inside `env(titlebar-area-width)`.
 * - native-inset (macOS): traffic lights sit in the top left. Leave TRAFFIC_LIGHT_INSET free.
 * - custom (Linux): the renderer draws all three buttons.
 */
export type WindowControls = "native-overlay" | "native-inset" | "custom" | "none";

export type ThemeChoice = "light" | "dark" | "system";

export interface ChromeColors {
  /** Window background, any CSS hex colour. Used before the first paint. */
  background: string;
  /** Colour of the window button glyphs on Windows. */
  symbol: string;
}

export interface WindowState {
  maximised: boolean;
  fullscreen: boolean;
  focused: boolean;
}

export type DesktopCommand = "settings" | "import";

export type GameSite = "lichess" | "chesscom";

export interface UpdateState {
  /**
   * unsupported: this copy does not update itself (browser, development, portable, macOS, Linux).
   * ready: downloaded, installs by itself when the app is closed.
   * failed: usually offline. It tries again on its own.
   */
  status: "unsupported" | "off" | "idle" | "checking" | "downloading" | "ready" | "failed";
  /** The new version, while downloading or ready. */
  version?: string;
  percent?: number;
}

export interface DesktopBridge {
  isDesktop: boolean;
  platform: "win32" | "darwin" | "linux" | "web";
  controls: WindowControls;
  version: string;
  minimise(): void;
  toggleMaximise(): void;
  close(): void;
  isMaximised(): Promise<boolean>;
  /** Calls back at once with the current state, then on every change. Returns an unsubscribe function. */
  onWindowState(cb: (state: WindowState) => void): () => void;
  /** Menu shortcuts: Ctrl+, and Ctrl+O. */
  onCommand(cb: (command: DesktopCommand) => void): () => void;
  /** Keeps the window background, native buttons and dialogs in step with the interface. */
  setTheme(theme: ThemeChoice, colors?: { light: ChromeColors; dark: ChromeColors }): void;
  /** Text of the chosen file, or null when cancelled. */
  openPgn(): Promise<string | null>;
  /** False when cancelled. */
  savePgn(name: string, text: string): Promise<boolean>;
  exportData(json: string): Promise<boolean>;
  importData(): Promise<string | null>;
  /** Calls back at once with the current state, then on every change. Returns an unsubscribe function. */
  onUpdate(cb: (state: UpdateState) => void): () => void;
  /** On by default. Remembered by the desktop shell, not in `Settings`. Read it back through `onUpdate`: "off". */
  setAutoUpdate(on: boolean): void;
  /** Writes today's backup from `exportAll()`. Use `useAutoBackup` instead of calling this. */
  autoBackup(json: string): Promise<boolean>;
  /**
   * PGN text of public games after `since` (milliseconds), oldest first and at most 200, so ask again
   * from the last one until nothing comes. Without `since`, the latest 50. Empty when there is nothing new.
   * Overlap is harmless: `addGames` skips games it knows. Rejects with a sentence that can be shown.
   */
  fetchGames(request: { site: GameSite; user: string; since?: number }): Promise<string>;
  /** Opens an allowed https link in the browser. */
  openExternal(url: string): Promise<boolean>;
}

/** Height of the title bar in CSS pixels. The native buttons on Windows are the same height. */
export const TITLE_BAR_HEIGHT = 44;
/** Space to leave free on the left for the macOS buttons. */
export const TRAFFIC_LIGHT_INSET = 80;

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

function pickFile(accept: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) file.text().then(resolve, reject);
      else resolve(null);
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

function download(name: string, text: string, type: string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Promise.resolve(true);
}

const noop = () => {};

const browserFallback: DesktopBridge = {
  isDesktop: false,
  platform: "web",
  controls: "none",
  version: "",
  minimise: noop,
  toggleMaximise: noop,
  close: noop,
  isMaximised: () => Promise.resolve(false),
  onWindowState(cb) {
    const read = () =>
      cb({
        maximised: false,
        fullscreen: document.fullscreenElement !== null,
        focused: document.hasFocus(),
      });
    if (typeof window === "undefined") return noop;
    read();
    window.addEventListener("focus", read);
    window.addEventListener("blur", read);
    return () => {
      window.removeEventListener("focus", read);
      window.removeEventListener("blur", read);
    };
  },
  onCommand: () => noop,
  setTheme: noop,
  openPgn: () => pickFile(".pgn,.txt"),
  savePgn: (name, text) => download(name, text, "application/x-chess-pgn"),
  exportData: (json) =>
    download(`chess-core-${new Date().toISOString().slice(0, 10)}.json`, json, "application/json"),
  importData: () => pickFile(".json"),
  onUpdate(cb) {
    cb({ status: "unsupported" });
    return noop;
  },
  setAutoUpdate: noop,
  autoBackup: () => Promise.resolve(false),
  fetchGames: () => Promise.reject(new Error("Games can only be fetched in the desktop app.")),
  openExternal(url) {
    window.open(url, "_blank", "noopener,noreferrer");
    return Promise.resolve(true);
  },
};

export function getDesktop(): DesktopBridge {
  return (typeof window !== "undefined" && window.desktop) || browserFallback;
}
