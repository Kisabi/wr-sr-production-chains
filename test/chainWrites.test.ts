import { defaultTarget } from "../src/ui/targets";
import { afterEach, expect, it, vi } from "vitest";
import { createChainWriter, mergeLibrary } from "../src/ui/chainWrites";
import { emptyChainState, makeSnapshot, renameChain, SAVED_CHAINS_KEY, serializeSavedChains } from "../src/ui/savedChains";

const snapshot = (name: string) => makeSnapshot({ ...emptyChainState(), targets: [defaultTarget()] }, name, {
  newId: () => name, now: new Date("2026-01-01"),
});
const a = snapshot("A");
const b = snapshot("B");
const renamed = { ...a, name: "Changed" };

afterEach(() => { vi.unstubAllGlobals(); });

it("S-125: правка над удалением сохраняется в обоих направлениях, неизменённая версия не воскресает", () => {
  for (const [local, remote] of [[[renamed], []], [[], [renamed]]]) {
    expect(mergeLibrary([a], local!, remote!, "Untitled")).toEqual({ chains: [renamed], conflict: true });
  }
  expect(mergeLibrary([a], [a], [], "Untitled")).toEqual({ chains: [], conflict: false });
  expect(mergeLibrary([a], [], [a], "Untitled")).toEqual({ chains: [], conflict: false });
});

it("S-125: правки разных цепочек не дублируются", () => {
  const other = { ...b, name: "Other" };
  expect(mergeLibrary([a, b], [renamed, b], [a, other], "Untitled")).toEqual({ chains: [renamed, other], conflict: false });
});

it("S-125: две вкладки читают состояние внутри одной именованной блокировки", async () => {
  let raw = serializeSavedChains([a, b]);
  let locked = false;
  let queue = Promise.resolve();
  const request = vi.fn((key: string, commit: () => unknown) => {
    expect(key).toBe(SAVED_CHAINS_KEY);
    const result = queue.then(() => {
      locked = true;
      try { return commit(); } finally { locked = false; }
    });
    queue = result.then(() => undefined);
    return result;
  });
  vi.stubGlobal("navigator", { locks: { request } });
  vi.stubGlobal("localStorage", {
    getItem: () => { expect(locked).toBe(true); return raw; },
    setItem: (_key: string, value: string) => { expect(locked).toBe(true); raw = value; },
  });
  const first = createChainWriter([a, b]);
  const second = createChainWriter([a, b]);
  await Promise.all([
    first(list => renameChain(list, "A", "One"), "Untitled"),
    second(list => renameChain(list, "B", "Two"), "Untitled"),
  ]);
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(raw).chains.map((c: typeof a) => c.name)).toEqual(["One", "Two"]);
});

it("S-126: отказ блокировки оставляет изменения в памяти до следующей успешной записи", async () => {
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", { getItem: () => serializeSavedChains([a]), setItem });
  vi.stubGlobal("navigator", { locks: { request: () => Promise.reject(new Error("blocked")) } });
  const write = createChainWriter([a]);
  expect(await write(() => [renamed], "Untitled")).toMatchObject({ ok: false, chains: [renamed] });
  expect(setItem).not.toHaveBeenCalled();
  vi.stubGlobal("navigator", {});
  expect(await write(list => [...list, b], "Untitled")).toMatchObject({ ok: true, chains: [renamed, b] });
  expect(setItem).toHaveBeenCalledWith(SAVED_CHAINS_KEY, serializeSavedChains([renamed, b]));
});
