// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { captureOnirigiriPanePicture } from "@riteofstring/onirigiri";
import { snapshotPanePicture } from "./panePictureSnapshot";
import { createSnapshotQueue } from "./panePictureQueue";
import { PICTURE_REST_MS } from "./panePictureIdle";

vi.mock("@riteofstring/onirigiri", () => ({ captureOnirigiriPanePicture: vi.fn() }));
vi.mock("@t3tools/web/src/hooks/useTheme", () => ({ useTheme: vi.fn() }));
vi.mock("@t3tools/web/src/hooks/useSettings", () => ({ useClientSettings: vi.fn() }));
vi.mock("@t3tools/web/src/state/entities", () => ({ useVisibleThreadShells: vi.fn() }));
vi.mock("./useWorkspacePanes", () => ({ threadPaneId: vi.fn() }));
const native = vi.mocked(captureOnirigiriPanePicture);
const picture = { image: new Blob(["native pixels"]), cssSize: { width: 400, height: 600 } };
let dispose: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 1),
  );
  vi.stubGlobal("cancelIdleCallback", clearTimeout);
  native.mockResolvedValue(picture);
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function pane() {
  const element = document.createElement("div");
  element.innerHTML =
    '<div contenteditable="true">draft</div><div style="overflow:auto">scrolled content</div>';
  element.lastElementChild!.scrollTop = 150;
  document.body.append(element);
  return element;
}
it("passes the original edited and scrolled DOM to native capture without cloning", async () => {
  const element = pane();
  const clone = vi.spyOn(element, "cloneNode");
  const signal = new AbortController().signal;
  expect(
    await snapshotPanePicture(
      element,
      () => true,
      async () => true,
      signal,
    ),
  ).toEqual(picture);
  expect(native).toHaveBeenCalledWith(element, signal, expect.any(Function));
  expect(element.firstElementChild!.textContent).toBe("draft");
  expect(element.lastElementChild!.scrollTop).toBe(150);
  expect(clone).not.toHaveBeenCalled();
});
it("leaves unsupported capture without substitute pixels", async () => {
  native.mockResolvedValue(null);
  expect(
    await snapshotPanePicture(
      pane(),
      () => true,
      async () => true,
    ),
  ).toBeNull();
});
it.each(["revision", "abort", "detach"])(
  "returns a completed capture to the caller after %s unless the pane detached",
  async (change) => {
    const element = pane();
    let finish!: (value: typeof picture) => void;
    native.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    let current = true;
    const controller = new AbortController();
    const result = snapshotPanePicture(
      element,
      () => current,
      async () => true,
      controller.signal,
    );
    while (native.mock.calls.length === 0) await Promise.resolve();
    if (change === "revision") current = false;
    if (change === "abort") controller.abort();
    if (change === "detach") element.remove();
    finish(picture);
    expect(await result).toBe(change === "detach" ? null : picture);
  },
);
it("does not start native work after cancelled phase admission or for live producers", async () => {
  const element = pane();
  expect(
    await snapshotPanePicture(
      element,
      () => true,
      async () => false,
    ),
  ).toBeNull();
  element.append(document.createElement("canvas"));
  expect(
    await snapshotPanePicture(
      element,
      () => true,
      async () => true,
    ),
  ).toBeNull();
  expect(native).not.toHaveBeenCalled();
});
/** A queue past the rest that a newly opened workspace starts with. */
function restedQueue() {
  const queue = createSnapshotQueue();
  vi.advanceTimersByTime(PICTURE_REST_MS);
  return queue;
}
it.each(["keydown", "wheel", "input", "compositionstart", "pointerdown", "motion", "disable"])(
  "cancels in-flight work on %s and keeps captures serial until work resumes",
  async (input) => {
    const queue = restedQueue();
    const active: AbortSignal[] = [];
    const finishes: (() => void)[] = [];
    const draw = vi.fn<Parameters<typeof queue.setDraw>[0]>(
      async (_id, _element, _can, _wait, signal) => {
        active.push(signal);
        await new Promise<void>((resolve) => finishes.push(resolve));
      },
    );
    dispose = queue.setDraw(
      draw,
      () => false,
      () => false,
    );
    queue.request("first", pane());
    queue.request("second", pane());
    await vi.advanceTimersByTimeAsync(300);
    expect(active).toHaveLength(1);
    if (input === "motion") queue.setActivity(true, true);
    else if (input === "disable") queue.setActivity(false, false);
    else
      window.dispatchEvent(
        input === "keydown"
          ? new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true })
          : new Event(input),
      );
    expect(active[0]!.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(active).toHaveLength(1);
    finishes[0]!();
    queue.setActivity(true, false);
    if (input === "pointerdown") window.dispatchEvent(new Event("pointerup"));
    await vi.advanceTimersByTimeAsync(300);
    expect(active).toHaveLength(input === "disable" ? 2 : 1);
    await vi.advanceTimersByTimeAsync(1800);
    expect(active).toHaveLength(2);
    finishes[1]!();
  },
);
function onScreenPane() {
  const element = pane();
  element.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100);
  return element;
}
it("takes an on-screen chat's picture only while a cover hides it, and stops when the cover goes", async () => {
  const queue = restedQueue();
  const active: AbortSignal[] = [];
  const draw = vi.fn<Parameters<typeof queue.setDraw>[0]>(
    async (_id, _element, _can, _wait, signal) => {
      active.push(signal);
      await new Promise<void>(() => {});
    },
  );
  dispose = queue.setDraw(
    draw,
    () => false,
    () => false,
  );
  const element = onScreenPane();
  queue.request("first", element);
  await vi.advanceTimersByTimeAsync(300);
  expect(draw).not.toHaveBeenCalled();
  expect(queue.shown(element)).toBe(true);
  queue.setCovered(true);
  expect(queue.shown(element)).toBe(false);
  await vi.advanceTimersByTimeAsync(300);
  expect(draw).toHaveBeenCalledOnce();
  queue.setCovered(false);
  expect(active[0]!.aborted).toBe(true);
});
it("pictures the most recently focused chat first", async () => {
  const queue = restedQueue();
  const order: string[] = [];
  const draw = vi.fn<Parameters<typeof queue.setDraw>[0]>(async (id) => {
    order.push(id);
  });
  const focusedAt = new Map([
    ["second", 2],
    ["third", 3],
  ]);
  dispose = queue.setDraw(
    draw,
    () => false,
    () => false,
    () => "ordinary",
    (id) => focusedAt.get(id) ?? 0,
  );
  for (const id of ["first", "second", "third"]) queue.request(id, pane());
  await vi.advanceTimersByTimeAsync(1000);
  expect(order).toEqual(["third", "second", "first"]);
});
it("saves a picture that finished encoding during motion only after the rest that follows", async () => {
  const queue = restedQueue();
  let finish!: () => void;
  const save = vi.fn();
  const draw = vi.fn<Parameters<typeof queue.setDraw>[0]>(async () => {
    await new Promise<void>((resolve) => (finish = resolve));
    return save;
  });
  dispose = queue.setDraw(
    draw,
    () => false,
    () => false,
  );
  queue.request("first", pane());
  await vi.advanceTimersByTimeAsync(300);
  expect(draw).toHaveBeenCalledOnce();
  queue.setActivity(true, true);
  finish();
  await vi.advanceTimersByTimeAsync(300);
  expect(save).not.toHaveBeenCalled();
  queue.setActivity(true, false);
  await vi.advanceTimersByTimeAsync(PICTURE_REST_MS - 100);
  expect(save).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(save).toHaveBeenCalledOnce();
});
it("waits for a few seconds of rest after a navigation key before starting a missing picture", async () => {
  const queue = restedQueue();
  const draw = vi.fn(async () => {});
  dispose = queue.setDraw(
    draw,
    () => false,
    () => false,
  );
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true }));
  queue.request("first", pane());
  await vi.advanceTimersByTimeAsync(1900);
  expect(draw).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(draw).toHaveBeenCalledOnce();
});

it("cancels scheduled phase admission without starting another capture early", async () => {
  const idle = new Map<number, IdleRequestCallback>();
  let serial = 0;
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) => {
    idle.set(++serial, callback);
    return serial;
  });
  vi.stubGlobal("cancelIdleCallback", (id: number) => idle.delete(id));
  const flush = () => {
    const callbacks = [...idle.values()];
    idle.clear();
    for (const callback of callbacks) callback({ didTimeout: false, timeRemaining: () => 50 });
  };
  const queue = restedQueue();
  let finish!: () => void;
  const admissions: boolean[] = [];
  const draw = vi.fn<Parameters<typeof queue.setDraw>[0]>(async (_id, _source, _can, wait) => {
    admissions.push(await wait());
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
  });
  dispose = queue.setDraw(
    draw,
    () => false,
    () => false,
  );
  queue.request("first", pane());
  queue.request("second", pane());
  await vi.advanceTimersByTimeAsync(300);
  flush();
  expect(draw).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event("input"));
  await Promise.resolve();
  expect(admissions).toEqual([false]);
  expect(idle.size).toBe(0);
  await vi.advanceTimersByTimeAsync(300);
  flush();
  expect(draw).toHaveBeenCalledOnce();
  finish();
  await vi.advanceTimersByTimeAsync(0);
  flush();
  expect(draw).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1800);
  flush();
  expect(draw).toHaveBeenCalledTimes(2);
  dispose();
});
