import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPackCache, loadBundledMotif, loadMotifPack, loadPackIndex, loadQuiet, loadSightPositions, loadStructures, setMinedSource } from ".";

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

  it("adds the learner's own positions, and does without them when they cannot be read", async () => {
    const bundled = await loadBundledMotif("fork");
    const own = { ...bundled.exercises[0], id: "m-1" };
    setMinedSource(async () => ({ exercises: [own, { ...own, id: "m-2", motif: "pin" }], foils: [], quiet: [] }));
    expect((await loadMotifPack("fork")).exercises.at(-1)?.id).toBe("m-1");
    expect((await loadMotifPack("fork")).exercises).toHaveLength(bundled.exercises.length + 1);
    setMinedSource(() => Promise.reject(new Error("closed")));
    expect(await loadMotifPack("fork")).toEqual(bundled);
    setMinedSource(null);
  });

  it("does not remember a failure", async () => {
    serve.mockResolvedValueOnce(new Response("", { status: 500 }));
    await expect(loadQuiet()).rejects.toThrow("position pack");
    expect((await loadQuiet()).length).toBeGreaterThan(0);
  });
});
