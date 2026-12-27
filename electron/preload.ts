import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { DesktopBridge, DesktopCommand, WindowState } from "../src/platform/desktop";
import { CH } from "./channels";

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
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
  onWindowState(cb) {
    let live = true;
    let changed = false;
    const off = subscribe<WindowState>(CH.state, (s) => {
      changed = true;
      cb(s);
    });
    void ipcRenderer.invoke(CH.getState).then((s: WindowState) => {
      if (live && !changed) cb(s);
    });
    return () => {
      live = false;
      off();
    };
  },
  onCommand: (cb) => subscribe<DesktopCommand>(CH.command, cb),
  setTheme: (theme, colors) => ipcRenderer.send(CH.theme, theme, colors),
  openPgn: () => ipcRenderer.invoke(CH.openPgn),
  savePgn: (name, text) => ipcRenderer.invoke(CH.savePgn, name, text),
  exportData: (json) => ipcRenderer.invoke(CH.exportData, json),
  importData: () => ipcRenderer.invoke(CH.importData),
  openExternal: (url) => ipcRenderer.invoke(CH.openExternal, url),
};

contextBridge.exposeInMainWorld("desktop", bridge);
