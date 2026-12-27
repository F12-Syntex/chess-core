/** Quiet updates from GitHub Releases: download in the background, install when the app is closed. */
import type { AppUpdater } from "electron-updater";
import type { UpdateState } from "../src/platform/desktop";

const FIRST_CHECK = 20_000;
const CHECK_EVERY = 6 * 60 * 60_000;

export class Updates {
  private state: UpdateState;
  private first: NodeJS.Timeout | undefined;
  private repeat: NodeJS.Timeout | undefined;

  /** `updater` is null where this copy cannot update itself: development, the portable build, macOS and Linux. */
  constructor(
    private readonly updater: AppUpdater | null,
    enabled: boolean,
    private readonly publish: (state: UpdateState) => void,
  ) {
    this.state = { status: updater ? (enabled ? "idle" : "off") : "unsupported" };
    if (!updater) return;
    updater.logger = null;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.on("update-available", (info) => this.set({ status: "downloading", version: info.version, percent: 0 }));
    updater.on("download-progress", (p) => {
      if (this.state.status !== "downloading") return;
      const percent = Math.round(p.percent);
      if (percent !== this.state.percent) this.set({ ...this.state, percent });
    });
    updater.on("update-not-available", () => this.set({ status: "idle" }));
    updater.on("update-downloaded", (info) => this.set({ status: "ready", version: info.version }));
    // Offline is normal. Nobody needs a message, the next check will do.
    updater.on("error", () => {
      if (this.state.status !== "ready") this.set({ status: "failed" });
    });
    this.setEnabled(enabled);
  }

  get current(): UpdateState {
    return this.state;
  }

  setEnabled(enabled: boolean): void {
    if (!this.updater) return;
    clearTimeout(this.first);
    clearInterval(this.repeat);
    this.updater.autoDownload = enabled;
    this.updater.autoInstallOnAppQuit = enabled;
    if (!enabled) {
      this.set({ status: "off" });
      return;
    }
    if (this.state.status === "off") this.set({ status: "idle" });
    this.first = setTimeout(() => this.check(), FIRST_CHECK);
    this.repeat = setInterval(() => this.check(), CHECK_EVERY);
  }

  private check(): void {
    if (this.state.status !== "idle" && this.state.status !== "failed") return;
    this.set({ status: "checking" });
    // Failures also arrive as an "error" event, handled above.
    this.updater?.checkForUpdates().catch(() => {});
  }

  private set(state: UpdateState): void {
    // Turned off while something was still running: stay off.
    if (this.updater?.autoDownload === false && state.status !== "off") return;
    this.state = state;
    this.publish(state);
  }
}
