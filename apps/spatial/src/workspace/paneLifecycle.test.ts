import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createPaneLifecycleStore, type PaneLifecycleStore } from "./paneLifecycle";

const stores: PaneLifecycleStore[] = [];
const panes = Array.from({ length: 40 }, (_, slot) => ({ paneId: `p${slot}`, plane: 0, slot }));
const mounted = (store: PaneLifecycleStore) =>
  panes.filter((p) => store.isMounted(p.paneId)).map((p) => p.paneId);
const releasable = () => ({ blocksRemoval: () => false, prepareRemoval: vi.fn() });
const make = () => {
  const store = createPaneLifecycleStore(panes, "p0");
  stores.push(store);
  return store;
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 1),
  );
  vi.stubGlobal("cancelIdleCallback", clearTimeout);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("retains loaded panes through a tour and evicts the farthest clean trees only after the quiet tail", () => {
  const store = make();
  store.setPictures(() => true);
  store.setVisible("p20", true);
  for (let i = 1; i < 39; i++) store.setFocus(`p${i}`);
  expect(mounted(store)).toHaveLength(39);
  vi.advanceTimersByTime(501);
  expect(mounted(store)).toHaveLength(10);
  expect(store.isMounted("p20")).toBe(true);
  expect(store.isMounted("p38")).toBe(true);
  expect(mounted(store)).toEqual(["p20", ...Array.from({ length: 9 }, (_, i) => `p${30 + i}`)]);
  expect(store.isMounted("p0")).toBe(false);
});

it.each(["batch", "successive"])(
  "releases removed visibility after %s closes and a later re-add",
  (removal) => {
    const store = make();
    store.setPictures(() => true);
    const removed = panes.slice(1, 15);
    for (const pane of removed) store.setVisible(pane.paneId, true);
    store.registerChat("p1", releasable());
    let current = panes;
    if (removal === "batch") {
      current = panes.filter((pane) => !removed.includes(pane));
      store.setPanes(current);
    } else {
      for (const pane of removed) {
        current = current.filter((entry) => entry !== pane);
        store.setPanes(current);
      }
    }
    for (let i = 15; i < 40; i++) store.setFocus(`p${i}`);
    vi.advanceTimersByTime(501);

    expect(mounted(store)).toEqual(panes.slice(30).map((pane) => pane.paneId));
    expect(store.timelineDeferred("p1")).toBe(false);
    store.setPanes(panes);
    expect(store.isMounted("p1")).toBe(false);
    store.setVisible("p1", true);
    expect(store.isMounted("p1")).toBe(true);
  },
);

it("admits the focused composer during motion and waits to load its timeline and neighbours", () => {
  const store = make();
  store.registerChat("p30", releasable());
  store.setPictures(() => true);
  store.setMoving(true);
  store.setFocus("p30");
  store.setVisible("p27", true);
  vi.advanceTimersByTime(5000);
  expect(mounted(store)).toEqual(["p0", "p30"]);
  expect(store.timelineDeferred("p30")).toBe(true);
  expect(store.holdsLiveInMotion("p30")).toBe(true);
  store.setMoving(false);
  store.setPresented("p30", true);
  expect(mounted(store)).toEqual(["p0", "p27", "p30"]);
});

it("retains dirty departures even beyond the retention cap", () => {
  const store = make();
  store.setPictures(() => false);
  for (let i = 1; i < 39; i++) store.setFocus(`p${i}`);
  vi.advanceTimersByTime(501);
  expect(mounted(store)).toHaveLength(39);
});

it("mounts one nearest unpictured tree per idle slot and waits for its picture", () => {
  const store = make();
  const pictured = new Set(["p0", "p2"]);
  store.setPictures((id) => pictured.has(id));
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(1999);
  expect(mounted(store)).toEqual(["p0"]);
  vi.advanceTimersByTime(2);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  vi.advanceTimersByTime(1000);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  store.contentMounted("p1");
  pictured.add("p1");
  store.setPictures((id) => pictured.has(id));
  vi.advanceTimersByTime(101);
  expect(mounted(store)).toEqual(["p0", "p1", "p3"]);
});

it("passes over a background chat whose composer never loads once its picture wait runs out", () => {
  const store = make();
  for (const id of ["p1", "p3"]) store.registerChat(id, releasable());
  store.setPictures((id) => ["p0", "p2"].includes(id));
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  expect(store.timelineDeferred("p1")).toBe(true);
  vi.advanceTimersByTime(10_200);
  expect(mounted(store)).toEqual(["p0", "p1", "p3"]);
  expect(store.timelineDeferred("p1")).toBe(true);
});

it("pictures every offscreen chat during one long rest, past the retention cap", () => {
  const store = make();
  const pictured = new Set(["p0"]);
  store.setPictures((id) => pictured.has(id));
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(501);
  for (let step = 0; step < 60 && pictured.size < panes.length; step++) {
    for (const id of mounted(store))
      if (!pictured.has(id)) {
        store.contentMounted(id);
        pictured.add(id);
      }
    store.setPictures((id) => pictured.has(id));
    vi.advanceTimersByTime(101);
  }
  expect(pictured.size).toBe(panes.length);
  expect(mounted(store).length).toBeLessThanOrEqual(10);
});

it("keeps the adjacent chats mounted in full screen even when their pictures are current", () => {
  const store = make();
  store.setPictures(() => true);
  store.setFocus("p5");
  store.setKeepNeighbours(true);
  vi.advanceTimersByTime(5000);
  expect(store.isMounted("p4")).toBe(true);
  expect(store.isMounted("p6")).toBe(true);
});

it("loads the four nearest offscreen chats under their pictures, one per idle slot, once rested", () => {
  const store = make();
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(1999);
  expect(mounted(store)).toEqual(["p0"]);
  vi.advanceTimersByTime(2);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  for (const id of ["p1", "p2", "p3", "p4"]) {
    store.contentMounted(id);
    vi.advanceTimersByTime(101);
  }
  vi.advanceTimersByTime(5000);
  expect(mounted(store)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
});

it("evicts no nearer chat to load a neighbour at the retention cap", () => {
  const store = createPaneLifecycleStore(panes, "p0", 3);
  stores.push(store);
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2001);
  for (const id of ["p1", "p2", "p3", "p4"]) {
    store.contentMounted(id);
    vi.advanceTimersByTime(101);
  }
  vi.advanceTimersByTime(5000);
  expect(mounted(store)).toEqual(["p0", "p1", "p2"]);
});

const dataReady = (store: PaneLifecycleStore) =>
  panes.filter((p) => store.keepsDataReady(p.paneId)).map((p) => p.paneId);

it("keeps the six nearest offscreen chats' data ready after the quiet tail without mounting them", () => {
  const store = make();
  store.setVisible("p0", true);
  store.setVisible("p1", true);
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(499);
  expect(dataReady(store)).toEqual([]);
  vi.advanceTimersByTime(3);
  expect(dataReady(store).length).toBeGreaterThan(0);
  expect(dataReady(store).length).toBeLessThan(6);
  vi.advanceTimersByTime(100);
  expect(dataReady(store)).toEqual(["p2", "p3", "p4", "p5", "p6", "p7"]);
  expect(mounted(store)).toEqual(["p0", "p1"]);
});

it("moves the ready data with the focus", () => {
  const store = make();
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
  store.setFocus("p20");
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toEqual(["p17", "p18", "p19", "p21", "p22", "p23"]);
});

it("readies no data without background pictures or while moving", () => {
  const store = make();
  store.setPictures(() => true);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toEqual([]);
  store.setBackgroundPictures(true);
  store.setMoving(true);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toEqual([]);
  store.setMoving(false);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toHaveLength(6);
});

it("stops readying data on entering overview and resumes at rest", () => {
  const store = make();
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(502);
  const before = dataReady(store);
  expect(before.length).toBeGreaterThan(0);
  expect(before.length).toBeLessThan(6);
  store.setOverview(true, null);
  store.setBackgroundPictures(false);
  vi.advanceTimersByTime(2000);
  expect(dataReady(store)).toEqual(before);
  store.setOverview(false, "p0");
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toHaveLength(6);
});

it("spends a ready slot on no chat that is already mounted", () => {
  const store = make();
  store.setPictures((id) => id !== "p1");
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2500);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  expect(dataReady(store)).toEqual(["p2", "p3", "p4", "p5", "p6", "p7"]);
});

it("waits for an idle slot with time to spare before readying data", () => {
  const store = make();
  let remaining = 0;
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) =>
    setTimeout(() => callback({ didTimeout: false, timeRemaining: () => remaining }), 1),
  );
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(700);
  expect(dataReady(store)).toEqual([]);
  remaining = 50;
  vi.advanceTimersByTime(100);
  expect(dataReady(store)).toHaveLength(6);
});

it("forgets ready data for panes that are removed", () => {
  const store = make();
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(700);
  expect(store.keepsDataReady("p1")).toBe(true);
  store.setPanes(panes.filter((pane) => pane.paneId !== "p1"));
  expect(store.keepsDataReady("p1")).toBe(false);
});

it("keeps loaded chats through a move and loads no other before the rest", () => {
  const store = make();
  store.setVisible("p0", true);
  store.setVisible("p1", true);
  for (const id of ["p0", "p1"]) store.registerChat(id, releasable());
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  store.setMoving(true);
  vi.advanceTimersByTime(48);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  store.setMoving(false);
  vi.advanceTimersByTime(1900);
  expect(mounted(store)).toEqual(["p0", "p1"]);
});

it("mounts an offscreen chat once its picture stops being current", () => {
  const store = make();
  store.setPictures(() => true);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(1500);
  expect(mounted(store)).toEqual(["p0"]);
  store.setPictures((id) => id !== "p7");
  vi.advanceTimersByTime(501);
  expect(mounted(store)).toEqual(["p0", "p7"]);
});

it("input restarts the rest interval before the next picture mount", () => {
  const store = make();
  store.setPictures((id) => id === "p0");
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(400);
  window.dispatchEvent(new Event("keydown"));
  vi.advanceTimersByTime(1999);
  expect(mounted(store)).toEqual(["p0"]);
  vi.advanceTimersByTime(2);
  expect(mounted(store)).toEqual(["p0", "p1"]);
});

it("protects the entire visible set when it exceeds the retained cap", () => {
  const store = createPaneLifecycleStore(panes, "p0", 2);
  stores.push(store);
  store.setPictures(() => true);
  for (const id of ["p1", "p2", "p3"]) store.setVisible(id, true);
  vi.advanceTimersByTime(1000);
  expect(mounted(store)).toEqual(["p0", "p1", "p2", "p3"]);
});

it("skips pictured neighbours for the nearest chat that lacks a picture", () => {
  const store = make();
  store.setPictures((id) => id === "p0" || id === "p1");
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(["p0", "p2"]);
});

it("pictures the chats focused most recently before nearer ones", () => {
  const store = make();
  store.setPictures((id) => id === "p0");
  vi.advanceTimersByTime(1);
  store.setMoving(true);
  store.setFocus("p20");
  vi.advanceTimersByTime(1);
  store.setFocus("p30");
  vi.advanceTimersByTime(1);
  store.setFocus("p0");
  store.setMoving(false);
  const pictured = new Set<string>();
  const take = (id: string) => {
    store.contentMounted(id);
    pictured.add(id);
    store.setPictures((pane) => pictured.has(pane));
  };
  store.setPictures((pane) => pictured.has(pane));
  expect(mounted(store)).toEqual(["p0"]);
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(["p0", "p30"]);
  take("p30");
  vi.advanceTimersByTime(101);
  expect(mounted(store)).toEqual(["p0", "p20", "p30"]);
  take("p20");
  vi.advanceTimersByTime(101);
  expect(mounted(store)).toEqual(["p0", "p1", "p20", "p30"]);
});

it("keeps dirty mounted panes beyond ten until their pictures become current", () => {
  const store = make();
  for (let i = 1; i < 15; i++) store.setFocus(`p${i}`);
  vi.advanceTimersByTime(501);
  expect(mounted(store)).toHaveLength(15);
  store.setPictures(() => true);
  expect(mounted(store)).toEqual(Array.from({ length: 10 }, (_, i) => `p${5 + i}`));
});

it("replaces distant clean trees with the nearest stale neighbours after a focus jump", () => {
  const store = make();
  const stale = new Set<string>();
  store.setPictures((id) => !stale.has(id));
  for (let i = 1; i < 40; i++) store.setFocus(`p${i}`);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(Array.from({ length: 10 }, (_, i) => `p${30 + i}`));
  for (let i = 1; i < 10; i++) stale.add(`p${i}`);
  store.setPictures((id) => !stale.has(id));
  store.setFocus("p0");
  store.setBackgroundPictures(true);
  for (let i = 1; i < 10; i++) {
    vi.advanceTimersByTime(101);
    store.contentMounted(`p${i}`);
    stale.delete(`p${i}`);
    store.setPictures((id) => !stale.has(id));
  }
  vi.advanceTimersByTime(101);
  expect(mounted(store)).toEqual(Array.from({ length: 10 }, (_, i) => `p${i}`));
});

it("keeps chat DOM through a move, then admits a cold focused chat whole before its peer", () => {
  const store = make();
  store.setVisible("p0", true);
  store.setPictures(() => true);
  const departing = releasable();
  store.registerChat("p0", departing);
  for (const id of ["p5", "p6"]) store.registerChat(id, releasable());
  store.setMoving(true);
  store.setVisible("p0", false);
  store.setFocus("p5");
  for (const id of ["p5", "p6"]) store.setVisible(id, true);
  vi.advanceTimersByTime(48);
  expect(departing.prepareRemoval).toHaveBeenCalledOnce();
  expect(store.holdsLiveInMotion("p0")).toBe(false);
  expect(mounted(store)).toEqual(["p0", "p5"]);
  store.setMoving(false);
  expect(mounted(store)).toEqual(["p0", "p5"]);
  expect(store.timelineDeferred("p5")).toBe(true);
  store.composerReady("p5");
  vi.advanceTimersByTime(16);
  expect(store.timelineDeferred("p5")).toBe(true);
  vi.advanceTimersByTime(16);
  expect(store.timelineDeferred("p5")).toBe(false);
  expect(mounted(store)).toEqual(["p0", "p5"]);
  store.setPresented("p5", true);
  expect(mounted(store)).toEqual(["p0", "p5", "p6"]);
  expect(store.timelineDeferred("p6")).toBe(true);
  store.composerReady("p6");
  vi.advanceTimersByTime(32);
  expect(store.timelineDeferred("p6")).toBe(false);
});

it("keeps only the focused chat live through a move and brings the others back one at a time", () => {
  const store = make();
  store.setPictures(() => true);
  const ids = ["p0", "p1", "p2", "p3", "p4"];
  for (const id of ids) {
    store.registerChat(id, releasable());
    store.setVisible(id, true);
    store.setPresented(id, true);
  }
  expect(mounted(store)).toEqual(ids);
  store.setMoving(true);
  expect(store.holdsLiveInMotion("p0")).toBe(true);
  expect(store.holdsLiveInMotion("p1")).toBe(false);
  store.setFocus("p1");
  expect(store.holdsLiveInMotion("p1")).toBe(true);
  expect(store.holdsLiveInMotion("p0")).toBe(false);
  expect(store.revealStep()).toBe(1);
  store.setVisible("p4", false);
  const covered = () => ids.filter((id) => store.coveredAtRest(id));
  expect(covered()).toEqual(["p0", "p2", "p3", "p4"]);
  store.setMoving(false);
  expect(covered()).toEqual(["p0", "p2", "p3"]);
  vi.advanceTimersByTime(32);
  expect(covered()).toEqual(["p0", "p3"]);
  vi.advanceTimersByTime(32);
  expect(covered()).toEqual(["p3"]);
  vi.advanceTimersByTime(32);
  expect(covered()).toEqual([]);
  expect(store.revealStep()).toBe(4);
});

it("covers no chat that was live for the move, and forgets the turns when the next move starts", () => {
  const store = make();
  store.setPictures(() => true);
  store.registerChat("p0", { blocksRemoval: () => true, prepareRemoval: vi.fn() });
  store.registerChat("p1", releasable());
  for (const id of ["p0", "p1"]) store.setVisible(id, true);
  store.setPresented("p0", true);
  store.setPresented("p1", true);
  store.setMoving(true);
  store.setFocus("p5");
  store.setMoving(false);
  const stoppedStep = store.revealStep();
  expect(store.coveredAtRest("p0")).toBe(false);
  expect(store.coveredAtRest("p1")).toBe(true);
  store.setMoving(true);
  vi.advanceTimersByTime(64);
  expect(store.coveredAtRest("p1")).toBe(true);
  expect(store.revealStep()).toBe(stoppedStep);
});

it("holds a blocked chat live for the entire move", () => {
  const store = make();
  store.setPictures(() => true);
  let blocked = true;
  const held = { blocksRemoval: vi.fn(() => blocked), prepareRemoval: vi.fn() };
  store.setVisible("p1", true);
  store.registerChat("p1", held);
  held.blocksRemoval.mockClear();
  store.setMoving(true);
  blocked = false;
  store.setPictures(() => true);
  vi.advanceTimersByTime(1000);
  expect(store.isMounted("p1")).toBe(true);
  expect(held.blocksRemoval).toHaveBeenCalledOnce();
  expect(held.prepareRemoval).not.toHaveBeenCalled();
  expect(store.holdsLiveInMotion("p1")).toBe(true);
  store.setMoving(false);
  expect(store.holdsLiveInMotion("p1")).toBeUndefined();
  store.setMoving(true);
  expect(store.holdsLiveInMotion("p1")).toBe(false);
  expect(held.prepareRemoval).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(32);
  expect(store.isMounted("p1")).toBe(true);
});

it("releases no timeline during a move that starts before its frame", () => {
  const store = make();
  store.registerChat("p5", releasable());
  store.setMoving(true);
  store.setFocus("p5");
  store.setVisible("p5", true);
  store.setMoving(false);
  store.composerReady("p5");
  vi.advanceTimersByTime(16);
  store.setMoving(true);
  vi.advanceTimersByTime(16);
  expect(store.timelineDeferred("p5")).toBe(true);
});

it("keeps background picture preparation behind the visible arrival and mounts its timeline after its composer", () => {
  const store = make();
  for (const id of ["p5", "p6", "p7"]) store.registerChat(id, releasable());
  store.setPictures((id) => id !== "p7");
  store.setBackgroundPictures(true);
  store.setMoving(true);
  store.setFocus("p7");
  store.contentMounted("p7");
  store.setFocus("p5");
  store.setVisible("p5", true);
  store.setVisible("p6", true);
  store.setMoving(false);
  vi.advanceTimersByTime(2000);
  expect(store.isMounted("p7")).toBe(false);
  store.composerReady("p5");
  vi.advanceTimersByTime(33);
  store.setPresented("p5", true);
  store.composerReady("p6");
  vi.advanceTimersByTime(50);
  expect(store.isMounted("p7")).toBe(false);
  store.setPresented("p6", true);
  vi.advanceTimersByTime(50);
  expect(store.isMounted("p7")).toBe(true);
  expect(store.timelineDeferred("p7")).toBe(true);
  vi.advanceTimersByTime(300);
  expect(store.timelineDeferred("p7")).toBe(true);
  store.contentMounted("p7");
  vi.advanceTimersByTime(200);
  expect(store.timelineDeferred("p7")).toBe(false);
});

it("stages a cold visible chat behind the whole focused chat, or after a wait if that one never shows", () => {
  const store = make();
  const arrived = () => mounted(store).filter((id) => id !== "p0");
  for (const id of ["p5", "p6", "p20", "p21"]) store.registerChat(id, releasable());
  store.setMoving(true);
  store.setFocus("p5");
  store.setVisible("p5", true);
  store.setVisible("p6", true);
  store.setMoving(false);
  expect(arrived()).toEqual(["p5"]);
  store.composerReady("p5");
  vi.advanceTimersByTime(32);
  expect(store.timelineDeferred("p5")).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(arrived()).toEqual(["p5"]);
  store.setPresented("p5", true);
  expect(arrived()).toEqual(["p5", "p6"]);
  expect(store.timelineDeferred("p6")).toBe(true);
  store.composerReady("p6");
  vi.advanceTimersByTime(32);
  expect(store.timelineDeferred("p6")).toBe(false);

  store.setMoving(true);
  store.setFocus("p20");
  for (const id of ["p5", "p6"]) store.setVisible(id, false);
  for (const id of ["p20", "p21"]) store.setVisible(id, true);
  vi.advanceTimersByTime(100);
  store.setMoving(false);
  vi.advanceTimersByTime(2400);
  expect(arrived()).toEqual(["p5", "p6", "p20"]);
  vi.advanceTimersByTime(200);
  expect(arrived()).toEqual(["p5", "p6", "p20", "p21"]);
  store.composerReady("p21");
  vi.advanceTimersByTime(64);
  expect(store.timelineDeferred("p21")).toBe(false);
});

it("does not wait for a pending composer that leaves the destination", () => {
  const store = make();
  for (const id of ["p0", "p1"]) {
    store.registerChat(id, releasable());
    store.setVisible(id, true);
  }
  store.setMoving(true);
  vi.advanceTimersByTime(32);
  store.setMoving(false);
  store.composerReady("p0");
  store.setMoving(true);
  store.setVisible("p1", false);
  store.setMoving(false);
  vi.advanceTimersByTime(32);
  expect(store.timelineDeferred("p0")).toBe(false);
});

it("remounts every visible chat, one at a time, when motion ends on an empty cell, pictured or not", () => {
  const store = make();
  store.setPictures((id) => id !== "p26");
  for (const id of ["p25", "p26", "p27"]) store.registerChat(id, releasable());
  store.setMoving(true);
  store.setFocus(null);
  for (const id of ["p25", "p26", "p27"]) store.setVisible(id, true);
  store.setMoving(false);
  const visibleMounted = () => mounted(store).filter((id) => id !== "p0");
  expect(visibleMounted()).toEqual(["p25"]);
  store.setPresented("p25", true);
  expect(visibleMounted()).toEqual(["p25", "p26"]);
  store.setPresented("p26", true);
  expect(visibleMounted()).toEqual(["p25", "p26", "p27"]);
});

it("admits no arriving chat in overview and restores focused-first admission when it ends", () => {
  const store = make();
  for (const id of ["p0", "p1", "p2"]) store.registerChat(id, releasable());
  store.setOverview(true, null);
  store.setMoving(true);
  for (const id of ["p1", "p2"]) store.setVisible(id, true);
  store.setMoving(false);
  vi.advanceTimersByTime(1000);
  expect(mounted(store)).toEqual(["p0"]);
  store.setOverview(false, "p1");
  expect(mounted(store)).toEqual(["p0", "p1"]);
  expect(store.timelineDeferred("p1")).toBe(true);
  expect(store.isMounted("p2")).toBe(false);
  store.composerReady("p1");
  expect(store.isMounted("p2")).toBe(false);
  store.setPresented("p1", true);
  expect(store.isMounted("p2")).toBe(true);
});

it("pictures unpictured chats behind their overview cards, on-screen and nearest the overview focus first", () => {
  const store = make();
  const pictured = new Set(["p0"]);
  store.setPictures((id) => pictured.has(id));
  store.setBackgroundPictures(true);
  store.setOverviewFocus("p20");
  store.setOverview(true, null);
  for (const id of ["p18", "p21", "p22"]) store.setVisible(id, true);
  const picture = (id: string) => {
    store.contentMounted(id);
    pictured.add(id);
    store.setPictures((candidate) => pictured.has(candidate));
    vi.advanceTimersByTime(102);
  };
  vi.advanceTimersByTime(1999);
  expect(mounted(store)).toEqual(["p0"]);
  vi.advanceTimersByTime(2);
  expect(mounted(store)).toEqual(["p0", "p21"]);
  picture("p21");
  expect(store.isMounted("p18")).toBe(true);
  picture("p18");
  expect(store.isMounted("p22")).toBe(true);
  picture("p22");
  expect(store.isMounted("p20")).toBe(true);
  expect(store.isMounted("p19")).toBe(false);
});

it("pictures the visible overview focus before an offscreen previously focused pane", () => {
  const store = createPaneLifecycleStore(panes, "p0", 1);
  stores.push(store);
  store.setPictures((id) => id === "p1" || id === "p0");
  store.setFocus("p1");
  store.setFocus("p0");
  vi.advanceTimersByTime(501);
  expect(store.isMounted("p1")).toBe(false);
  store.setPictures((id) => id === "p0");
  store.setBackgroundPictures(true);
  store.setOverviewFocus("p20");
  store.setOverview(true, null);
  store.setVisible("p20", true);
  store.setVisible("p21", true);
  vi.advanceTimersByTime(2001);
  expect(store.pictureMount("p20")).toBe("background");
  expect(store.isMounted("p1")).toBe(false);
});

it("still pictures no chat that is on screen outside overview", () => {
  const store = make();
  store.setPictures(() => false);
  store.setBackgroundPictures(true);
  store.setVisible("p1", true);
  vi.advanceTimersByTime(2001);
  expect(store.isMounted("p1")).toBe(true);
  expect(store.pictureMount("p1")).toBe("ordinary");
  expect(store.pictureMount("p2")).toBe("background");
});

it("drops a chat still loading for its picture a frame after input arrives, and keeps one that has loaded", () => {
  const store = make();
  store.setPictures((id) => id === "p0");
  store.setBackgroundPictures(true);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  window.dispatchEvent(new Event("keydown"));
  expect(mounted(store)).toEqual(["p0", "p1"]);
  vi.advanceTimersByTime(16);
  expect(mounted(store)).toEqual(["p0"]);
  vi.advanceTimersByTime(2001);
  expect(mounted(store)).toEqual(["p0", "p1"]);
  store.contentMounted("p1");
  window.dispatchEvent(new Event("keydown"));
  expect(mounted(store)).toEqual(["p0", "p1"]);
});

it("keeps the eight chats viewed last loaded, wherever they are, when recent chats are kept", () => {
  const store = make();
  store.setPictures(() => true);
  store.setKeepRecent(true);
  const tour = [5, 30, 12, 38, 2, 25, 17, 33, 8, 21, 36, 14];
  for (const slot of tour) {
    vi.advanceTimersByTime(1);
    store.setFocus(`p${slot}`);
  }
  vi.advanceTimersByTime(501);
  const recent = tour.slice(-9).map((slot) => `p${slot}`);
  expect(mounted(store).toSorted()).toEqual(recent.toSorted());

  store.setKeepRecent(false);
  vi.advanceTimersByTime(501);
  expect(mounted(store)).toHaveLength(9);
});

it("counts chats scrolled past without focus as recent and keeps eight beyond those on screen", () => {
  const store = make();
  store.setPictures(() => true);
  store.setKeepRecent(true);
  for (const slot of [3, 6, 9, 12, 15, 18, 21, 24, 27, 30]) {
    vi.advanceTimersByTime(1);
    store.setFocus(`p${slot}`);
  }
  vi.advanceTimersByTime(1);
  store.setVisible("p38", true);
  vi.advanceTimersByTime(501);
  vi.advanceTimersByTime(1);
  store.setVisible("p38", false);
  vi.advanceTimersByTime(501);
  const kept = ["p30", "p38", "p27", "p24", "p21", "p18", "p15", "p12", "p9"];
  expect(mounted(store).toSorted()).toEqual(kept.toSorted());
});

it("mounts a chat taking another's place at once, with its timeline shown", () => {
  const store = make();
  store.registerChat("p30", releasable());
  store.admit("tab");
  store.setPanes([...panes.filter((p) => p.paneId !== "p0"), { paneId: "tab", plane: 0, slot: 0 }]);
  store.registerChat("tab", releasable());
  expect(store.isMounted("tab")).toBe(true);
  expect(store.pictureMount("tab")).toBe("ordinary");
  expect(store.timelineDeferred("tab")).toBe(false);
  expect(store.isMounted("p30")).toBe(false);
});

it("admits the destination when overview ends after focus has changed during motion", () => {
  const store = make();
  store.registerChat("p7", releasable());
  store.setOverview(true, null);
  store.setMoving(true);
  store.setFocus("p7");
  expect(store.isMounted("p7")).toBe(false);
  store.setOverview(false, "p7");
  expect(store.isMounted("p7")).toBe(true);
  expect(store.holdsLiveInMotion("p7")).toBe(true);
  expect(store.timelineDeferred("p7")).toBe(true);
});

it("releases unfinished offscreen hops but keeps pending edits during rapid moves", () => {
  const store = make();
  for (const id of ["p1", "p2", "p3", "p4"]) {
    store.registerChat(id, {
      blocksRemoval: (transit) => !transit || id === "p2",
      prepareRemoval: vi.fn(),
    });
  }
  store.setMoving(true);
  for (const id of ["p1", "p2", "p3", "p4"]) store.setFocus(id);
  expect(mounted(store)).toEqual(["p0", "p2", "p4"]);
  expect(store.holdsLiveInMotion("p1")).toBeUndefined();
  expect(store.holdsLiveInMotion("p2")).toBe(true);
  expect(store.holdsLiveInMotion("p4")).toBe(true);
});

it("does not throw when setVisible is called for a pane not yet in the layout map", () => {
  const store = make();
  expect(() => store.setVisible("draft-not-yet-placed", true)).not.toThrow();
  expect(() => store.setVisible("draft-not-yet-placed", false)).not.toThrow();
});
