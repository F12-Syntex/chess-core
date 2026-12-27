import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPackCache, loadMotifPack, loadPackIndex, loadQuiet, loadSightPositions, loadStructures } from ".";

const serve = vi.fn(async (url: string) => {
  const file = path.resolve("public", `.${url}`);
  if (!fs.existsSync(file)) return new Response("", { status: 404 });
  return new Response(fs.readFileSync(file));
});

beforeEach(() => {
  clearPackCache();
  serve.mockClear();
  vi.stubGlobal("fetch", serve);
});
afterEach(() => vi.unstubAllGlobals());

describe("pack loader", () => {
  it("reads every file and agrees with the index", async () => {
    const index = await loadPackIndex();
    const fork = await loadMotifPack("fork");
    expect(fork.exercises.length).toBe(index.motifs.fork.exercises);
    expect(fork.anchors).toHaveLength(2);
    expect((await loadStructures()).length).toBe(12);
    expect((await loadSightPositions()).length).toBe(index.sight);
    expect((await loadQuiet()).length).toBe(index.quiet);
  });

  it("reads a file once", async () => {
    await Promise.all([loadMotifPack("pin"), loadMotifPack("pin")]);
    await loadMotifPack("pin");
    expect(serve).toHaveBeenCalledTimes(1);
  });

  it("does not remember a failure", async () => {
    serve.mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(loadQuiet()).rejects.toThrow("position pack");
    expect((await loadQuiet()).length).toBeGreaterThan(0);
  });
});
