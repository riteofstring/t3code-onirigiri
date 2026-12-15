// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createSnapshotQueue, onScreen } from "./panePictureQueue";

afterEach(() => document.body.replaceChildren());

it.each([
  [100, true],
  [5000, false],
])("places a chat by its pane's box at %s without measuring inside the pane", (left, expected) => {
  const pane = document.createElement("section");
  pane.dataset.onirigiriSlot = "pane";
  pane.getBoundingClientRect = () => new DOMRect(left, 0, 400, 580);
  const content = document.createElement("div");
  const measured = vi.fn(() => new DOMRect(0, 0, 400, 580));
  content.getBoundingClientRect = measured;
  pane.append(content);
  document.body.append(pane);
  expect(onScreen(content)).toBe(expected);
  expect(measured).not.toHaveBeenCalled();
});

it("protects a visible live chat from capture while other overview panes are covered", () => {
  const queue = createSnapshotQueue();
  const pane = document.createElement("div");
  pane.getBoundingClientRect = () => new DOMRect(10, 10, 400, 580);
  queue.setCovered(true);
  pane.dataset.onirigiriContentReady = "false";
  expect(queue.shown(pane)).toBe(false);
  pane.dataset.onirigiriContentReady = "true";
  expect(queue.shown(pane)).toBe(true);
});

it("does not starve a covered background capture when an on-screen ordinary pane is pending", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", (cb: IdleRequestCallback) =>
    setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1),
  );
  vi.stubGlobal("cancelIdleCallback", (id: number) => clearTimeout(id));
  try {
    const queue = createSnapshotQueue();
    queue.setCovered(true);
    const liveOrdinary = document.createElement("div");
    liveOrdinary.dataset.onirigiriContentReady = "true";
    liveOrdinary.getBoundingClientRect = () => new DOMRect(10, 10, 400, 580);
    const coveredBackground = document.createElement("div");
    coveredBackground.dataset.onirigiriContentReady = "false";
    coveredBackground.getBoundingClientRect = () => new DOMRect(420, 10, 400, 580);
    document.body.append(liveOrdinary, coveredBackground);

    const admitted: string[] = [];
    const dispose = queue.setDraw(
      async (paneId, _el, _canStart, waitToDraw) => {
        if (await waitToDraw()) admitted.push(paneId);
      },
      () => false,
      () => false,
      (paneId) => (paneId === "bg" ? "background" : "ordinary"),
    );
    queue.request("ord", liveOrdinary);
    queue.request("bg", coveredBackground);
    await vi.advanceTimersByTimeAsync(2500);
    expect(admitted).toEqual(["bg"]);
    dispose();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
