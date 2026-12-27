/** IPC channel names shared by main and preload. */
export const CH = {
  minimise: "window:minimise",
  toggleMaximise: "window:toggle-maximise",
  close: "window:close",
  getState: "window:get-state",
  state: "window:state",
  command: "app:command",
  theme: "app:theme",
  openPgn: "file:open-pgn",
  savePgn: "file:save-pgn",
  exportData: "file:export-data",
  importData: "file:import-data",
  openExternal: "app:open-external",
} as const;
