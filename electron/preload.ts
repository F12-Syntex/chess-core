import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { DesktopBridge, DesktopCommand, UpdateState, WindowState } from "../src/platform/desktop";
import { CH } from "./channels";

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

/** Current value first, then every change. */
function watch<T>(get: string, channel: string, cb: (value: T) => void): () => void {
  let settled = false;
  const off = subscribe<T>(channel, (value) => {
    settled = true;
    cb(value);
  });
  void ipcRenderer.invoke(get).then((value: T) => {
    if (!settled) cb(value);
  });
  return () => {
    settled = true;
    off();
  };
}

/** Electron wraps errors from the main process in its own words. Screens want only the sentence. */
async function ask<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return (await ipcRenderer.invoke(channel, ...args)) as T;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    throw new Error(text.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ""));
  }
}

const version =
  process.argv.find((a) => a.startsWith("--chess-core-version="))?.split("=")[1] ?? "";
const platform =
  process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";

const bridge: DesktopBridge = {
  isDesktop: true,
  platform,
  controls:
    platform === "win32" ? "native-overlay" : platform === "darwin" ? "native-inset" : "custom",
  version,
  minimise: () => ipcRenderer.send(CH.minimise),
  toggleMaximise: () => ipcRenderer.send(CH.toggleMaximise),
  close: () => ipcRenderer.send(CH.close),
  isMaximised: async () => ((await ipcRenderer.invoke(CH.getState)) as WindowState).maximised,
  onWindowState: (cb) => watch<WindowState>(CH.getState, CH.state, cb),
  onCommand: (cb) => subscribe<DesktopCommand>(CH.command, cb),
  setTheme: (theme, colors) => ipcRenderer.send(CH.theme, theme, colors),
  openPgn: () => ask(CH.openPgn),
  savePgn: (name, text) => ask(CH.savePgn, name, text),
  exportData: (json) => ask(CH.exportData, json),
  importData: () => ask(CH.importData),
  onUpdate: (cb) => watch<UpdateState>(CH.getUpdate, CH.update, cb),
  setAutoUpdate: (on) => ipcRenderer.send(CH.autoUpdate, on),
  autoBackup: (json) => ask(CH.autoBackup, json),
  fetchGames: (request) => ask(CH.fetchGames, request),
  openExternal: (url) => ask(CH.openExternal, url),
};

contextBridge.exposeInMainWorld("desktop", bridge);
