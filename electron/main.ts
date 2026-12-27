import fs from "node:fs/promises";
import path from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  protocol,
  screen,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from "electron";
import { autoUpdater } from "electron-updater";
import {
  TITLE_BAR_HEIGHT,
  type ChromeColors,
  type DesktopCommand,
  type ThemeChoice,
  type WindowState,
} from "../src/platform/desktop";
import {
  APP_HOST,
  APP_ORIGIN,
  APP_SCHEME,
  assetCandidates,
  contentSecurityPolicy,
  inlineScriptHashes,
  isAllowedExternal,
  mimeType,
} from "./assets";
import { writeBackup } from "./backups";
import { CH } from "./channels";
import { GAME_HOSTS, GameFetcher } from "./games";
import { Updates } from "./updates";
import { fitBounds, JsonFile, MIN_HEIGHT, MIN_WIDTH, type Rect } from "./window-state";

const DEV = !app.isPackaged && process.argv.includes("--dev");
const DEV_ORIGIN = "http://localhost:3210";
const HOME_ORIGIN = DEV ? DEV_ORIGIN : APP_ORIGIN;
const OUT_DIR = path.join(app.getAppPath(), "out");
const MAX_IMPORT_BYTES = 64 * 1024 * 1024;

const DEFAULT_COLORS: { light: ChromeColors; dark: ChromeColors } = {
  // --chrome and --ink-2 from globals.css.
  light: { background: "#f2f3f5", symbol: "#555b66" },
  dark: { background: "#101215", symbol: "#b0b6c0" },
};

interface SavedShell {
  bounds: Rect;
  maximised: boolean;
  theme: ThemeChoice;
  colors: { light: ChromeColors; dark: ChromeColors };
  autoUpdate: boolean;
}

let win: BrowserWindow | null = null;
let saved: SavedShell;
let store: JsonFile<SavedShell>;
let updates: Updates;

/* ------------------------------ protocol ------------------------------ */

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      codeCache: true,
    },
  },
]);

const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function reply(file: string, body: Buffer<ArrayBuffer>, status: number): Response {
  const type = mimeType(file);
  const hashes = type.startsWith("text/html") ? inlineScriptHashes(body.toString("utf8")) : [];
  return new Response(body, {
    status,
    headers: {
      ...ISOLATION,
      "Content-Type": type,
      "Content-Security-Policy": contentSecurityPolicy(hashes),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-cache",
    },
  });
}

async function readFirst(files: string[]): Promise<{ file: string; body: Buffer<ArrayBuffer> } | null> {
  for (const file of files) {
    try {
      return { file, body: await fs.readFile(file) };
    } catch {
      // Missing, or a directory. Try the next one.
    }
  }
  return null;
}

function serveApp(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== APP_HOST) return new Response("Not found", { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    const found = await readFirst(assetCandidates(OUT_DIR, url.pathname));
    if (found) return reply(found.file, found.body, 200);
    const isPage = (request.headers.get("accept") ?? "").includes("text/html");
    const missing = isPage ? await readFirst([path.join(OUT_DIR, "404.html")]) : null;
    if (missing) return reply(missing.file, missing.body, 404);
    return new Response("Not found", { status: 404, headers: ISOLATION });
  });
}

/* ------------------------------ lockdown ------------------------------ */

function lockDownSession(): void {
  const ses = session.defaultSession;
  // The app is offline. Nothing leaves the machine, whatever a page tries.
  ses.webRequest.onBeforeRequest((details, done) => {
    const { protocol: scheme, host } = new URL(details.url);
    const local = [`${APP_SCHEME}:`, "blob:", "data:", "devtools:", "chrome-extension:"];
    const ok = local.includes(scheme) || (DEV && host === new URL(DEV_ORIGIN).host);
    done({ cancel: !ok });
  });
  if (DEV) {
    // Next's dev server cannot send these for a static export, and the threaded engine needs them.
    ses.webRequest.onHeadersReceived((details, done) => {
      const responseHeaders: Record<string, string | string[]> = { ...details.responseHeaders };
      for (const [key, value] of Object.entries(ISOLATION)) responseHeaders[key] = [value];
      done({ responseHeaders });
    });
  }
  const allowed = new Set(["clipboard-sanitized-write", "fullscreen"]);
  ses.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  ses.setSpellCheckerEnabled(false);
}

/**
 * Game downloads get a session of their own, in memory, that can reach two hosts and nothing else.
 * The window's session stays closed.
 */
function gameFetcher(): GameFetcher {
  const ses = session.fromPartition("games", { cache: false });
  ses.setUserAgent(`ChessCore/${app.getVersion()}`);
  ses.webRequest.onBeforeRequest((details, done) => {
    const { protocol: scheme, host } = new URL(details.url);
    done({ cancel: scheme !== "https:" || !GAME_HOSTS.includes(host) });
  });
  return new GameFetcher({ fetch: (url, init) => ses.fetch(url, init) });
}

function openExternal(url: string): boolean {
  if (!isAllowedExternal(url)) return false;
  void shell.openExternal(url);
  return true;
}

app.on("web-contents-created", (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  const guard = (event: { preventDefault(): void }, url: string) => {
    let origin = "";
    try {
      const u = new URL(url);
      origin = `${u.protocol}//${u.host}`;
    } catch {
      // Falls through to the block below.
    }
    if (origin === HOME_ORIGIN) return;
    event.preventDefault();
    openExternal(url);
  };
  contents.on("will-navigate", (event) => guard(event, event.url));
  contents.on("will-redirect", (event) => guard(event, event.url));
  contents.on("will-frame-navigate", (event) => guard(event, event.url));
  contents.on("will-attach-webview", (event) => event.preventDefault());
});

/* ------------------------------- window ------------------------------- */

function chromeColors(): ChromeColors {
  return nativeTheme.shouldUseDarkColors ? saved.colors.dark : saved.colors.light;
}

function applyChrome(): void {
  if (!win || win.isDestroyed()) return;
  const { background, symbol } = chromeColors();
  win.setBackgroundColor(background);
  if (process.platform === "win32") {
    win.setTitleBarOverlay({
      color: "#00000000",
      symbolColor: symbol,
      height: TITLE_BAR_HEIGHT,
    });
  }
}

function windowState(): WindowState {
  return {
    maximised: win?.isMaximized() ?? false,
    fullscreen: win?.isFullScreen() ?? false,
    focused: win?.isFocused() ?? false,
  };
}

function saveShell(): void {
  if (win && !win.isDestroyed()) {
    saved.bounds = win.getNormalBounds();
    saved.maximised = win.isMaximized();
  }
  store.write(saved);
}

function titleBarOptions(): Electron.BrowserWindowConstructorOptions {
  if (process.platform === "win32") {
    return {
      titleBarStyle: "hidden",
      titleBarOverlay: {
        color: "#00000000",
        symbolColor: chromeColors().symbol,
        height: TITLE_BAR_HEIGHT,
      },
    };
  }
  if (process.platform === "darwin") {
    return { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 18, y: 15 } };
  }
  return { frame: false, icon: path.join(OUT_DIR, "brand", "cut-knight-icon-dark.png") };
}

function createWindow(): void {
  const primary = screen.getPrimaryDisplay();
  const areas = [
    primary.workArea,
    ...screen
      .getAllDisplays()
      .filter((d) => d.id !== primary.id)
      .map((d) => d.workArea),
  ];
  const created = new BrowserWindow({
    ...fitBounds(saved.bounds, areas),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    title: "Chess Core",
    backgroundColor: chromeColors().background,
    roundedCorners: true,
    hasShadow: true,
    ...titleBarOptions(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      devTools: !app.isPackaged,
      additionalArguments: [`--chess-core-version=${app.getVersion()}`],
    },
  });
  win = created;
  created.setMenuBarVisibility(false);

  const reveal = () => {
    if (created.isDestroyed() || created.isVisible()) return;
    if (saved.maximised) created.maximize();
    created.show();
  };
  created.once("ready-to-show", reveal);
  created.webContents.once("did-fail-load", reveal);
  // Some graphics drivers never report a first frame. A late window beats an invisible one.
  setTimeout(reveal, 5_000);

  const publish = () => {
    if (!created.isDestroyed()) created.webContents.send(CH.state, windowState());
  };
  let timer: NodeJS.Timeout | undefined;
  const remember = () => {
    clearTimeout(timer);
    timer = setTimeout(saveShell, 400);
  };
  created.on("maximize", publish);
  created.on("unmaximize", publish);
  created.on("enter-full-screen", publish);
  created.on("leave-full-screen", publish);
  created.on("focus", publish);
  created.on("blur", publish);
  created.on("resize", remember);
  created.on("move", remember);
  created.on("close", () => {
    clearTimeout(timer);
    saveShell();
  });
  created.on("closed", () => {
    if (win === created) win = null;
  });

  let crashes = 0;
  created.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit" || created.isDestroyed() || ++crashes > 2) return;
    created.webContents.reload();
  });

  void created.loadURL(`${HOME_ORIGIN}/`);
}

/* -------------------------------- menu -------------------------------- */

/** No menu bar is drawn on Windows and Linux, but the shortcuts work. */
function buildMenu(): Menu {
  const send = (command: DesktopCommand) => () => win?.webContents.send(CH.command, command);
  const mac = process.platform === "darwin";
  const settings: MenuItemConstructorOptions = {
    label: "Settings",
    accelerator: "CmdOrCtrl+,",
    click: send("settings"),
  };
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              settings,
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: "File",
      submenu: [
        { label: "Import games", accelerator: "CmdOrCtrl+O", click: send("import") },
        ...(mac ? [] : [settings]),
        { type: "separator" },
        mac ? { role: "close" } : { role: "quit", accelerator: "Ctrl+Q" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(app.isPackaged
          ? []
          : ([
              { type: "separator" },
              { role: "reload" },
              { role: "toggleDevTools" },
            ] satisfies MenuItemConstructorOptions[])),
      ],
    },
    { role: "windowMenu" },
  ];
  return Menu.buildFromTemplate(template);
}

/* --------------------------------- ipc -------------------------------- */

function trusted(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (!win || !frame || event.sender !== win.webContents || frame !== win.webContents.mainFrame) {
    return false;
  }
  return frame.url.startsWith(`${HOME_ORIGIN}/`);
}

function on(channel: string, handler: (...args: unknown[]) => void): void {
  ipcMain.on(channel, (event, ...args) => {
    if (trusted(event)) handler(...args);
  });
}

function handle(channel: string, handler: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error("Blocked");
    return handler(...args);
  });
}

const backupDir = () => path.join(app.getPath("userData"), "backups");

async function openText(
  title: string,
  name: string,
  extensions: string[],
  defaultPath?: string,
): Promise<string | null> {
  if (!win) return null;
  const picked = await dialog.showOpenDialog(win, {
    title,
    ...(defaultPath ? { defaultPath } : {}),
    properties: ["openFile"],
    filters: [{ name, extensions }],
  });
  const file = picked.filePaths[0];
  if (picked.canceled || !file) return null;
  if ((await fs.stat(file)).size > MAX_IMPORT_BYTES) throw new Error("That file is too large.");
  return fs.readFile(file, "utf8");
}

async function saveText(
  defaultName: string,
  text: unknown,
  name: string,
  extension: string,
): Promise<boolean> {
  if (!win || typeof text !== "string") return false;
  const safe = defaultName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  const base = (safe || "chess-core").slice(0, 120);
  const picked = await dialog.showSaveDialog(win, {
    defaultPath: path.join(
      app.getPath("documents"),
      base.toLowerCase().endsWith(`.${extension}`) ? base : `${base}.${extension}`,
    ),
    filters: [{ name, extensions: [extension] }],
  });
  if (picked.canceled || !picked.filePath) return false;
  await fs.writeFile(picked.filePath, text, "utf8");
  return true;
}

function isColors(value: unknown): value is ChromeColors {
  if (!value || typeof value !== "object") return false;
  const { background, symbol } = value as Record<string, unknown>;
  return [background, symbol].every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
}

function registerIpc(): void {
  on(CH.minimise, () => win?.minimize());
  on(CH.toggleMaximise, () => {
    if (win?.isMaximized()) win.unmaximize();
    else win?.maximize();
  });
  on(CH.close, () => win?.close());
  handle(CH.getState, windowState);

  on(CH.theme, (theme, colors) => {
    if (theme !== "light" && theme !== "dark" && theme !== "system") return;
    saved.theme = theme;
    const next = colors as Partial<typeof saved.colors> | undefined;
    if (isColors(next?.light) && isColors(next?.dark)) {
      saved.colors = { light: next.light, dark: next.dark };
    }
    nativeTheme.themeSource = theme;
    applyChrome();
    saveShell();
  });

  handle(CH.openPgn, () => openText("Import games", "Chess games", ["pgn", "txt"]));
  handle(CH.importData, async () => {
    const kept = await fs.access(backupDir()).then(() => true, () => false);
    return openText("Restore a backup", "Chess Core backup", ["json"], kept ? backupDir() : undefined);
  });
  handle(CH.autoBackup, (json) => writeBackup(backupDir(), json));

  const games = gameFetcher();
  handle(CH.fetchGames, (request) => games.fetchGames(request));

  handle(CH.getUpdate, () => updates.current);
  on(CH.autoUpdate, (enabled) => {
    if (typeof enabled !== "boolean") return;
    saved.autoUpdate = enabled;
    updates.setEnabled(enabled);
    saveShell();
  });
  handle(CH.savePgn, (name, text) =>
    saveText(typeof name === "string" ? name : "game", text, "Chess games", "pgn"),
  );
  handle(CH.exportData, (text) =>
    saveText(
      `chess-core-${new Date().toISOString().slice(0, 10)}`,
      text,
      "Chess Core backup",
      "json",
    ),
  );
  handle(CH.openExternal, (url) => typeof url === "string" && openExternal(url));
}

/* -------------------------------- start ------------------------------- */

async function waitForDevServer(): Promise<void> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await net.fetch(DEV_ORIGIN)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

app.setName("Chess Core");
if (process.platform === "win32") app.setAppUserModelId("com.f12syntex.chesscore");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  void app.whenReady().then(async () => {
    store = new JsonFile<SavedShell>(path.join(app.getPath("userData"), "window.json"));
    const read = store.read();
    saved = {
      bounds: read.bounds as Rect,
      maximised: read.maximised === true,
      theme: read.theme === "light" || read.theme === "dark" ? read.theme : "system",
      colors:
        isColors(read.colors?.light) && isColors(read.colors?.dark) ? read.colors : DEFAULT_COLORS,
      autoUpdate: read.autoUpdate !== false,
    };
    nativeTheme.themeSource = saved.theme;
    nativeTheme.on("updated", applyChrome);

    lockDownSession();
    if (DEV) await waitForDevServer();
    else serveApp();
    Menu.setApplicationMenu(buildMenu());
    // Releases only carry the Windows installer. The portable copy has nothing to install over.
    const canUpdate =
      app.isPackaged && process.platform === "win32" && !process.env.PORTABLE_EXECUTABLE_FILE;
    updates = new Updates(canUpdate ? autoUpdater : null, saved.autoUpdate, (state) => {
      if (win && !win.isDestroyed()) win.webContents.send(CH.update, state);
    });
    registerIpc();
    createWindow();

    app.on("activate", () => {
      if (!win) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
