import {
  assertOnirigiriLayout,
  createWorkspaceScene,
  OnirigiriLayoutEngine,
  OnirigiriLayoutStore,
  serializeWorkspaceLayout,
  type OnirigiriPaneDefinition,
} from "@riteofstring/onirigiri";
import { afterEach, expect, it, vi } from "vite-plus/test";

import {
  createPaneLayoutPersistence,
  cycleColumnWidth,
  fitRows,
  pullPane,
  placePane,
  placePaneInSplit,
  replacePane,
  dockPane,
  splitPlacementOf,
  reconcilePaneLayout,
  threadLayoutPositions,
  readPaneLayout,
  rippleRemovedSlots,
  writePaneLayout,
} from "./workspaceLayout";

const viewport = { x: 0, y: 0, width: 1600, height: 1000 };
const pane = (paneId: string, planeIndex: number, slotIndex: number): OnirigiriPaneDefinition => ({
  paneId,
  planeIndex,
  slotIndex,
  surfaceKind: "thread",
  title: paneId,
});

it("retains manual sizes when membership changes and applies the row default to new panes", () => {
  const panes = [pane("manual", 0, 0), pane("default", 1, 0)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const engine = new OnirigiriLayoutEngine(scene);
  const store = new OnirigiriLayoutStore(engine, scene, cursor);
  store.resizePaneRow("manual", 300);
  store.resizePaneColumn("manual", { unit: "px", value: 640 });
  store.setPaneDefaults({ paneDefaults: { height: 420 } });
  const next = createWorkspaceScene({
    gridAxes: "spatial",
    panes: [...panes, pane("added", 2, 1)],
    paneDefaults: { height: 420 },
  });
  const layout = reconcilePaneLayout(
    serializeWorkspaceLayout(next.scene, next.cursor),
    serializeWorkspaceLayout(engine.toScene(), store.getSnapshot().cursor),
  );
  store.restoreLayout(layout, { keepPresentation: true });
  const boxes = () =>
    Object.fromEntries(engine.paneWorldBoxes(viewport).map((box) => [box.paneId, box]));
  expect(boxes().manual).toMatchObject({ height: 300, width: 640 });
  expect(boxes().default).toMatchObject({ height: 420 });
  expect(boxes().added).toMatchObject({ height: 420 });

  store.setPaneDefaults({ paneDefaults: { height: 500 } });
  expect(boxes().manual).toMatchObject({ height: 300 });
  expect(boxes().default).toMatchObject({ height: 500 });
  expect(boxes().added).toMatchObject({ height: 500 });
  store.resetWorkspaceSizing(viewport);
  expect(Object.values(boxes()).map((box) => box.height)).toEqual([500, 500, 500]);
});

it("gives a pane added to a resized row that row's height", () => {
  const panes = [pane("resized", 0, 0), pane("other", 1, 0)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const engine = new OnirigiriLayoutEngine(scene);
  const store = new OnirigiriLayoutStore(engine, scene, cursor);
  store.resizePaneRow("resized", 300);
  const next = createWorkspaceScene({
    gridAxes: "spatial",
    panes: [pane("resized", 0, 0), pane("added", 0, 1), pane("other", 1, 0)],
  });
  store.restoreLayout(
    reconcilePaneLayout(
      serializeWorkspaceLayout(next.scene, next.cursor),
      serializeWorkspaceLayout(engine.toScene(), store.getSnapshot().cursor),
    ),
    { keepPresentation: true },
  );
  const boxes = Object.fromEntries(engine.paneWorldBoxes(viewport).map((box) => [box.paneId, box]));
  expect(boxes.added?.height).toBe(300);
  expect(boxes.other?.height).not.toBe(300);
});

it("preserves the split proportions of surviving panes when another pane is removed", () => {
  const panes = [
    { ...pane("upper", 0, 0), columnId: "stack", weight: 1 },
    { ...pane("lower", 0, 0), columnId: "stack", weight: 3 },
    pane("removed", 0, 1),
  ];
  const original = createWorkspaceScene({ panes });
  const next = createWorkspaceScene({
    panes: panes.slice(0, 2).map(({ weight: _weight, ...item }) => item),
  });
  const layout = reconcilePaneLayout(
    serializeWorkspaceLayout(next.scene, next.cursor),
    serializeWorkspaceLayout(original.scene, original.cursor),
  );
  const restored = createWorkspaceScene({ initialLayout: layout });
  const engine = new OnirigiriLayoutEngine(restored.scene);
  const boxes = engine.paneWorldBoxes(viewport);
  expect(boxes).toHaveLength(2);
  expect(boxes[1]!.height).toBeCloseTo(boxes[0]!.height * 3);
});

const layoutFor = (panes: OnirigiriPaneDefinition[]) => {
  const { scene, cursor } = createWorkspaceScene({
    id: "onirigiri-t3",
    gridAxes: "spatial",
    panes,
  });
  return serializeWorkspaceLayout(scene, cursor);
};

it("keeps an empty grid selection when panes arrive and after serializing the layout", () => {
  const panes = [pane("origin", 0, 0), pane("right", 0, 2), pane("lower", 2, 0)];
  const initial = createWorkspaceScene({ id: "onirigiri-t3", gridAxes: "spatial", panes });
  const engine = new OnirigiriLayoutEngine(initial.scene);
  const store = new OnirigiriLayoutStore(engine, initial.scene, initial.cursor);
  expect(store.moveFocus("right")).toBe(true);
  expect(store.getSnapshot()).toMatchObject({
    cursor: { column: 1, row: 0, split: 0 },
    focusedPaneId: null,
  });
  expect(store.moveFocus("down")).toBe(true);
  const current = serializeWorkspaceLayout(engine.toScene(), store.getSnapshot().cursor);
  const fresh = layoutFor([...panes, pane("new-project", 3, 0)]);
  const reconciled = reconcilePaneLayout(fresh, current);
  assertOnirigiriLayout(reconciled);
  store.restoreLayout(reconciled, { keepPresentation: true });
  expect(store.getSnapshot()).toMatchObject({
    cursor: { column: 1, row: 1, split: 0 },
    focusedPaneId: null,
  });
  expect(reconciled.panes).toHaveLength(4);

  const restored = createWorkspaceScene({ initialLayout: JSON.parse(JSON.stringify(reconciled)) });
  const restoredStore = new OnirigiriLayoutStore(
    new OnirigiriLayoutEngine(restored.scene),
    restored.scene,
    restored.cursor,
  );
  expect(restoredStore.getSnapshot()).toMatchObject({
    cursor: { column: 1, row: 1, split: 0 },
    focusedPaneId: null,
  });
});

it("keeps negative empty coordinates while honoring an explicit pane selection", () => {
  const fresh = layoutFor([pane("origin", 0, 0), pane("other", 1, 1)]);
  const current = { ...fresh, cursor: { column: -3, row: -2, split: 0 } };
  expect(reconcilePaneLayout(fresh, current).cursor).toEqual(current.cursor);
  const selected = reconcilePaneLayout(fresh, current, "other");
  expect(selected.cursor).toEqual({ column: 1, row: 1, split: 0 });

  const removed = reconcilePaneLayout(layoutFor([pane("origin", 0, 0)]), selected);
  expect(removed.cursor).toEqual(selected.cursor);
});

it("keeps a pane's actual 2D position, identity and size through fresh metadata and membership", () => {
  const panes = [pane("moved", 0, 0), pane("neighbor", 0, 1), pane("removed", 1, 1)];
  const initial = createWorkspaceScene({ id: "onirigiri-t3", gridAxes: "spatial", panes });
  const engine = new OnirigiriLayoutEngine(initial.scene);
  const store = new OnirigiriLayoutStore(engine, initial.scene, initial.cursor);
  store.focusPane("moved");
  store.resizePaneRow("moved", 300);
  store.resizePaneColumn("moved", { unit: "px", value: 640 });
  expect(store.moveFocusedPane("down")).toBe(true);
  expect(store.moveFocusedPane("down")).toBe(true);
  expect(store.moveFocusedPane("left")).toBe(true);
  const current = serializeWorkspaceLayout(engine.toScene(), store.getSnapshot().cursor);
  expect(threadLayoutPositions(current)).toContainEqual({ paneId: "moved", plane: 2, slot: -1 });
  const currentCopy = structuredClone(current);
  const updated = layoutFor([
    { ...panes[0]!, title: "Renamed", data: { revision: 2 } },
    panes[1]!,
    pane("added", 4, 0),
  ]);
  const reconciled = reconcilePaneLayout(updated, current, "moved");
  assertOnirigiriLayout(reconciled);
  expect(current).toEqual(currentCopy);
  store.restoreLayout(reconciled, { keepPresentation: true });
  const after = serializeWorkspaceLayout(engine.toScene(), store.getSnapshot().cursor);
  expect(threadLayoutPositions(after)).toContainEqual({ paneId: "moved", plane: 2, slot: -1 });
  expect(after.panes.find((p) => p.paneId === "moved")).toMatchObject({
    title: "Renamed",
    data: { revision: 2 },
  });
  expect(after.panes.some((p) => p.paneId === "removed")).toBe(false);
  expect(after.panes.some((p) => p.paneId === "added")).toBe(true);
  expect(engine.paneWorldBoxes(viewport).find((box) => box.paneId === "moved")).toMatchObject({
    width: 640,
    height: 300,
  });
  expect(store.focusedPaneId()).toBe("moved");
});

it("keeps saved panes in place when a new pane joins Freeform", () => {
  const fresh = layoutFor([pane("owner", 0, 0), pane("new-tool", 0, 1), pane("neighbor", 0, 2)]);
  const current = layoutFor([pane("owner", 0, 4), pane("neighbor", 0, 5)]);
  for (const column of current.columns) column.planeIndex = 3;
  const reconciled = reconcilePaneLayout(fresh, current, "new-tool");
  assertOnirigiriLayout(reconciled);
  expect(threadLayoutPositions(reconciled)).toEqual([
    { paneId: "new-tool", plane: 0, slot: 1 },
    { paneId: "owner", plane: 3, slot: 4 },
    { paneId: "neighbor", plane: 3, slot: 5 },
  ]);
  expect(reconciled.cursor).toEqual({ column: 1, row: 0, split: 0 });
});

it("preserves separate Freeform, Strip and Sidebar groups arrangements across reload and excludes stale panes", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  const strip = layoutFor([pane("saved", 0, 6)]);
  const rows = layoutFor([pane("saved", 0, 0), pane("archived", 1, 2)]);
  rows.columns[0]!.planeIndex = 3;
  rows.columns[0]!.slotIndex = -2;
  rows.columns[1]!.planeIndex = 5;
  const freeform = placePane(
    layoutFor([pane("other", 0, 2), pane("saved", 0, 3), pane("archived", 0, 4)]),
    "saved",
    { plane: 3, slot: 4 },
  );
  writePaneLayout("strip", strip);
  writePaneLayout("group-rows", rows);
  writePaneLayout("freeform", freeform);
  const manual = reconcilePaneLayout(
    layoutFor([pane("saved", 0, 0), pane("other", 0, 1)]),
    readPaneLayout("freeform")!,
    "saved",
    0,
    "freeform",
  );
  assertOnirigiriLayout(manual);
  expect(threadLayoutPositions(manual)).toEqual([
    { paneId: "other", plane: 0, slot: 2 },
    { paneId: "saved", plane: 3, slot: 4 },
  ]);
  expect(manual.cursor).toEqual({ row: 3, column: 4, split: 0 });
  const restored = reconcilePaneLayout(
    layoutFor([pane("saved", 0, 0)]),
    readPaneLayout("group-rows")!,
    undefined,
    0,
    "group-rows",
  );
  const { scene } = createWorkspaceScene({ initialLayout: restored });
  expect(scene.panes.map((pane) => pane.paneId)).toEqual(["saved"]);
  expect(threadLayoutPositions(restored)).toEqual([{ paneId: "saved", plane: 0, slot: -2 }]);
  expect(readPaneLayout("strip")).toEqual(strip);
  storage.set("onirigiri-t3:layout:group-rows", "malformed");
  expect(readPaneLayout("group-rows")).toBeNull();
  storage.set("onirigiri-t3:layout:group-rows", JSON.stringify({ ...rows, id: "another-app" }));
  expect(readPaneLayout("group-rows")).toBeNull();
});

it("fills a free cell without shifting manual Freeform positions when a chat arrives", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  writePaneLayout("freeform", layoutFor([pane("first", 0, 4), pane("second", 0, 10)]));
  const fresh = layoutFor([pane("new", 0, 0), pane("first", 0, 1), pane("second", 1, 0)]);
  writePaneLayout(
    "strip",
    layoutFor([pane("new", 0, 0), pane("first", 0, 1), pane("second", 0, 2)]),
  );
  const restored = reconcilePaneLayout(fresh, readPaneLayout("freeform")!, "first", 0, "freeform");
  assertOnirigiriLayout(restored);
  expect(threadLayoutPositions(restored)).toEqual([
    { paneId: "new", plane: 0, slot: 0 },
    { paneId: "first", plane: 0, slot: 4 },
    { paneId: "second", plane: 0, slot: 10 },
  ]);
  expect(restored.cursor).toEqual({ row: 0, column: 4, split: 0 });
});

it("coalesces repeated resizing writes and flushes the latest arrangement before reload", () => {
  vi.useFakeTimers();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  const persistence = createPaneLayoutPersistence("group-rows");
  persistence.save(layoutFor([pane("one", 0, 0)]));
  vi.advanceTimersByTime(100);
  persistence.save(layoutFor([pane("one", 0, 2)]));
  vi.advanceTimersByTime(100);
  expect(readPaneLayout("group-rows")).toBeNull();
  vi.advanceTimersByTime(100);
  expect(threadLayoutPositions(readPaneLayout("group-rows")!)).toEqual([
    { paneId: "one", plane: 0, slot: 2 },
  ]);
  persistence.save(layoutFor([pane("one", 0, 4)]));
  persistence.flush();
  expect(threadLayoutPositions(readPaneLayout("group-rows")!)).toEqual([
    { paneId: "one", plane: 0, slot: 4 },
  ]);
  expect(vi.getTimerCount()).toBe(0);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("places a new pane before a row's first pane or in a row above or below the panes", () => {
  const panes = [pane("a", 0, 0), pane("b", 0, 1), pane("c", 1, 0), pane("new", 0, 2)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const layout = serializeWorkspaceLayout(scene, cursor);
  const where = (next: typeof layout) =>
    Object.fromEntries(
      next.columns.map((column) => [
        column.cells[0]!.paneId,
        [column.planeIndex, column.slotIndex ?? column.index],
      ]),
    );
  const before = placePane(layout, "new", { plane: 0, slot: 0 });
  expect(where(before)).toEqual({ new: [0, 0], a: [0, 1], b: [0, 2], c: [1, 0] });
  expect(before.cursor).toMatchObject({ row: 0, column: 0 });
  const above = placePane(layout, "new", { plane: -2, slot: 0 });
  expect(where(above)).toEqual({ new: [0, 0], a: [2, 0], b: [2, 1], c: [3, 0] });
  expect(() => assertOnirigiriLayout(above)).not.toThrow();
  const below = placePane(layout, "new", { plane: 3, slot: 1 });
  expect(where(below)).toEqual({ a: [0, 0], b: [0, 1], c: [1, 0], new: [3, 1] });
  expect(() => assertOnirigiriLayout(below)).not.toThrow();
});

it("places a new pane in an empty grid cell without moving other panes", () => {
  const panes = [pane("a", 0, 0), pane("b", 1, 0), pane("new", 0, 1)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const layout = serializeWorkspaceLayout(scene, cursor);
  const where = (next: typeof layout) =>
    Object.fromEntries(
      next.columns.map((column) => [
        column.cells[0]!.paneId,
        [column.planeIndex, column.slotIndex ?? column.index],
      ]),
    );
  expect(where(placePane(layout, "new", { plane: 1, slot: 3 }))).toEqual({
    a: [0, 0],
    b: [1, 0],
    new: [1, 3],
  });
  expect(where(placePane(layout, "new", { plane: 1, slot: -1 }))).toEqual({
    a: [0, 1],
    b: [1, 1],
    new: [1, 0],
  });
});

it("gives a pane placed in a new row the default height instead of a neighbour's", () => {
  const panes = [pane("a", 0, 0), pane("new", 0, 1)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const layout = serializeWorkspaceLayout(scene, cursor);
  const resized = {
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      cells: column.cells.map((cell) => ({ ...cell, heightPx: 320 })),
    })),
  };
  const height = (next: typeof layout, paneId: string) =>
    next.columns.find((column) => column.cells[0]!.paneId === paneId)!.cells[0]!.heightPx;
  expect(height(placePane(resized, "new", { plane: 1, slot: 0, heightPx: null }), "new")).toBe(
    undefined,
  );
  expect(height(placePane(resized, "new", { plane: 0, slot: 2, matchPaneId: "a" }), "new")).toBe(
    320,
  );
});

it("moves an existing pane into a cell without shifting its old neighbours, keeping the cursor", () => {
  const panes = [pane("draft", 0, 0), pane("a", 0, 1), pane("b", 1, 0)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const layout = {
    ...serializeWorkspaceLayout(scene, cursor),
    cursor: { column: 5, row: 0, split: 0 },
  };
  const next = placePane(
    layout,
    "draft",
    { plane: 0, slot: 3 },
    { focusPaneId: null, inserted: false },
  );
  expect(
    Object.fromEntries(
      next.columns.map((column) => [
        column.cells[0]!.paneId,
        [column.planeIndex, column.slotIndex ?? column.index],
      ]),
    ),
  ).toEqual({ a: [0, 1], draft: [0, 3], b: [1, 0] });
  expect(next.cursor).toEqual({ column: 5, row: 0, split: 0 });
});

it("keeps an empty-cell cursor on the same cell when a pane placed left of every pane shifts the grid", () => {
  const panes = [pane("a", 0, 0), pane("b", 0, 1), pane("new", 0, 2)];
  const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
  const layout = {
    ...serializeWorkspaceLayout(scene, cursor),
    cursor: { column: -1, row: 0, split: 0 },
  };
  const next = placePane(layout, "new", { plane: 0, slot: -2 }, { focusPaneId: null });
  expect(next.cursor).toEqual({ column: 1, row: 0, split: 0 });
  const row = placePane(layout, "new", { plane: -2, slot: 0 }, { focusPaneId: null });
  expect(row.cursor).toEqual({ column: -1, row: 2, split: 0 });
});

it("puts a chat started in an empty pane in that pane's cell after the empty pane closes", () => {
  const panes = [pane("empty", 0, 1), pane("a", 0, 2), pane("b", 0, 3)];
  const current = layoutFor(panes);
  const arrived = reconcilePaneLayout(
    layoutFor([pane("empty", 0, 1), pane("a", 0, 2), pane("chat", 0, 3), pane("b", 0, 4)]),
    current,
  );
  const settled = placePane(
    reconcilePaneLayout(layoutFor([pane("a", 0, 2), pane("chat", 0, 3), pane("b", 0, 4)]), arrived),
    "chat",
    { plane: 0, slot: 1, inserted: true },
    { focusPaneId: null, inserted: true },
  );
  expect(
    Object.fromEntries(
      settled.columns.map((column) => [column.cells[0]!.paneId, column.slotIndex ?? column.index]),
    ),
  ).toEqual({ chat: 1, a: 2, b: 3 });
});

function stripLayout(ids: readonly string[]) {
  const { scene, cursor } = createWorkspaceScene({
    id: "onirigiri-t3",
    gridAxes: "horizontal",
    panes: ids.map((id, index) => pane(id, 0, index)),
  });
  return serializeWorkspaceLayout(scene, cursor);
}

const below = (anchorPaneId: string) => ({ anchorPaneId, position: "below" as const });

const columnsOf = (layout: ReturnType<typeof stripLayout>) =>
  layout.columns.map((column) => column.cells.map((cell) => cell.paneId));

it("keeps the trailing column distinct after docking from the left and reopening Strip", () => {
  const fresh = stripLayout(["a", "b", "c"]);
  const split = dockPane(fresh, "a", "b", "below");
  const restored = reconcilePaneLayout(fresh, split, "a", 0, "strip");
  assertOnirigiriLayout(restored);
  expect(columnsOf(restored)).toEqual([["b", "a"], ["c"]]);
  expect(restored.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1]);
});

it("separates a Strip split after one member moves to another sidebar group", () => {
  const fresh = stripLayout(["a", "b", "c"]);
  const split = placePaneInSplit(fresh, "b", below("a"));
  const groups = new Map([
    ["a", "g"],
    ["b", "g"],
    ["c", null],
  ]);
  const restore = () => reconcilePaneLayout(fresh, split, "b", 0, "group-strip", groups);
  expect(columnsOf(restore())).toEqual([["a", "b"], ["c"]]);
  groups.set("b", null);
  expect(columnsOf(restore())).toEqual([["a"], ["b"], ["c"]]);
});

it("restores group order in a strip without losing a split or changing the Freeform strip", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  const projects = stripLayout(["a", "b", "c"]);
  const grouped = placePaneInSplit(stripLayout(["a", "b", "c"]), "b", below("a"));
  writePaneLayout("group-strip", grouped);
  writePaneLayout("strip", projects);
  const next = reconcilePaneLayout(
    stripLayout(["c", "a", "b"]),
    readPaneLayout("group-strip")!,
    "b",
    0,
    "group-strip",
  );
  assertOnirigiriLayout(next);
  expect(columnsOf(next)).toEqual([["c"], ["a", "b"]]);
  expect(next.cursor).toEqual({ column: 1, row: 0, split: 1 });
  expect(readPaneLayout("strip")).toEqual(projects);
});

it("places a new pane below another as a split of its column and focuses it", () => {
  const layout = placePaneInSplit(stripLayout(["a", "b", "new", "c"]), "new", below("a"));
  assertOnirigiriLayout(layout);
  expect(columnsOf(layout)).toEqual([["a", "new"], ["b"], ["c"]]);
  expect(layout.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1, 2]);
  expect(layout.cursor).toEqual({ column: 0, row: 0, split: 1 });
  expect(layout.panes.find((entry) => entry.paneId === "new")?.columnId).toBe(
    layout.columns[0]!.columnId,
  );
  const engine = new OnirigiriLayoutEngine(createWorkspaceScene({ initialLayout: layout }).scene);
  const boxes = Object.fromEntries(engine.paneWorldBoxes(viewport).map((box) => [box.paneId, box]));
  expect(boxes.new!.x).toBe(boxes.a!.x);
  expect(boxes.new!.y).toBeGreaterThan(boxes.a!.y);
});

it("pulls a split pane out into its own column on either side, and a lone pane into its neighbour", () => {
  const split = placePaneInSplit(stripLayout(["a", "b", "new"]), "new", below("a"));
  const right = pullPane(split, "new", "right");
  assertOnirigiriLayout(right);
  expect(columnsOf(right)).toEqual([["a"], ["new"], ["b"]]);
  expect(right.cursor).toEqual({ column: 1, row: 0, split: 0 });
  const left = pullPane(split, "new", "left");
  expect(columnsOf(left)).toEqual([["new"], ["a"], ["b"]]);
  expect(new Set(left.columns.map((column) => column.columnId)).size).toBe(3);

  const joined = pullPane(right, "new", "left");
  assertOnirigiriLayout(joined);
  expect(columnsOf(joined)).toEqual([["a", "new"], ["b"]]);
  expect(joined.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1]);
  expect(joined.cursor).toEqual({ column: 0, row: 0, split: 1 });
  expect(columnsOf(pullPane(right, "new", "right"))).toEqual([["a"], ["b", "new"]]);
  const edge = stripLayout(["a", "b"]);
  expect(pullPane(edge, "a", "left")).toBe(edge);
});

it("cycles a column through a third, half, two thirds and full width, then wraps", () => {
  const bounds = { available: 1200, minimum: 300, maximum: 1200 };
  const widths: number[] = [];
  let layout = stripLayout(["a", "b"]);
  expect(layout.columns[0]!.widthSpec).toEqual({ unit: "px", value: 520 });
  for (let step = 0; step < 5; step += 1) {
    layout = cycleColumnWidth(layout, "a", bounds);
    widths.push(layout.columns[0]!.widthSpec.value);
  }
  expect(widths).toEqual([600, 800, 1200, 400, 600]);
  expect(layout.columns[0]).toMatchObject({ widthOverride: true, widthSpec: { unit: "px" } });
  expect(layout.columns[1]!.widthOverride).not.toBe(true);
  const capped: number[] = [];
  let narrow = stripLayout(["a"]);
  for (let step = 0; step < 4; step += 1) {
    narrow = cycleColumnWidth(narrow, "a", { ...bounds, maximum: 700 });
    capped.push(narrow.columns[0]!.widthSpec.value);
  }
  expect(capped).toEqual([600, 700, 400, 600]);
});

it("remembers where a pane sits in its split so a replacement can take the same place", () => {
  const split = placePaneInSplit(
    placePaneInSplit(stripLayout(["a", "b", "c", "x"]), "b", below("a")),
    "c",
    below("b"),
  );
  expect(columnsOf(split)).toEqual([["a", "b", "c"], ["x"]]);
  expect(splitPlacementOf(split, "a")).toEqual({ anchorPaneId: "b", position: "above" });
  expect(splitPlacementOf(split, "c")).toEqual(below("b"));
  const replaced = placePaneInSplit(split, "x", { anchorPaneId: "b", position: "above" });
  assertOnirigiriLayout(replaced);
  expect(columnsOf(replaced)).toEqual([["a", "x", "b", "c"]]);
  expect(splitPlacementOf(stripLayout(["a"]), "a")).toBeNull();
});

it("puts a pane in another pane's cell, closing the column it leaves and keeping focus with it", () => {
  const split = placePaneInSplit(stripLayout(["a", "b", "c", "d"]), "b", below("a"));
  const swapped = replacePane(split, "b", "d");
  assertOnirigiriLayout(swapped);
  expect(columnsOf(swapped)).toEqual([["a", "d"], ["c"]]);
  expect(swapped.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1]);
  expect(swapped.cursor).toEqual({ column: 0, row: 0, split: 1 });

  const joined = replacePane(stripLayout(["a", "b", "c"]), "b", "a");
  assertOnirigiriLayout(joined);
  expect(columnsOf(joined)).toEqual([["a"], ["c"]]);
  expect(joined.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1]);
  expect(joined.cursor).toEqual({ column: 0, row: 0, split: 0 });

  const fresh = replacePane(stripLayout(["a", "b"]), "a", "new");
  assertOnirigiriLayout(fresh);
  expect(columnsOf(fresh)).toEqual([["new"], ["b"]]);
  expect(replacePane(fresh, "missing", "b")).toBe(fresh);
});

it("docks a pane above or below another, leaving any split it was in", () => {
  const layout = stripLayout(["a", "b", "c", "d"]);
  const below = dockPane(layout, "d", "b", "below");
  assertOnirigiriLayout(below);
  expect(columnsOf(below)).toEqual([["a"], ["b", "d"], ["c"]]);
  const above = dockPane(below, "d", "c", "above");
  assertOnirigiriLayout(above);
  expect(columnsOf(above)).toEqual([["a"], ["b"], ["d", "c"]]);
  expect(dockPane(layout, "a", "a", "below")).toBe(layout);
});

it("docks a pane in a new column to the right of another, from either side or out of a split", () => {
  const layout = stripLayout(["a", "b", "c", "d"]);
  const fromRight = dockPane(layout, "d", "a", "new-column");
  assertOnirigiriLayout(fromRight);
  expect(columnsOf(fromRight)).toEqual([["a"], ["d"], ["b"], ["c"]]);
  expect(fromRight.columns.map((column) => column.slotIndex ?? column.index)).toEqual([0, 1, 2, 3]);
  const fromLeft = dockPane(layout, "a", "c", "new-column");
  assertOnirigiriLayout(fromLeft);
  expect(columnsOf(fromLeft)).toEqual([["b"], ["c"], ["a"], ["d"]]);
  const split = dockPane(layout, "d", "b", "below");
  const out = dockPane(split, "d", "b", "new-column");
  assertOnirigiriLayout(out);
  expect(columnsOf(out)).toEqual([["a"], ["b"], ["d"], ["c"]]);
  expect(out.cursor).toEqual({ column: 2, row: 0, split: 0 });
});

it("splits a pane left or right inside the same cell with horizontal splitAxis", () => {
  const layout = stripLayout(["a", "b", "c"]);
  const rightSplit = dockPane(layout, "c", "a", "right");
  assertOnirigiriLayout(rightSplit);
  expect(columnsOf(rightSplit)).toEqual([["a", "c"], ["b"]]);
  expect(rightSplit.columns[0]!.splitAxis).toBe("horizontal");
  expect(rightSplit.cursor).toEqual({ column: 0, row: 0, split: 1 });
  expect(splitPlacementOf(rightSplit, "c")).toEqual({ anchorPaneId: "a", position: "right" });
  expect(splitPlacementOf(rightSplit, "a")).toEqual({ anchorPaneId: "c", position: "left" });

  const leftSplit = dockPane(rightSplit, "c", "b", "left");
  assertOnirigiriLayout(leftSplit);
  expect(columnsOf(leftSplit)).toEqual([["a"], ["c", "b"]]);
  expect(leftSplit.columns[0]!.splitAxis).toBeUndefined();
  expect(leftSplit.columns[1]!.splitAxis).toBe("horizontal");
  expect(leftSplit.cursor).toEqual({ column: 1, row: 0, split: 0 });

  const fitted = fitRows(leftSplit, 800, 1000, 12);
  expect(fitted.columns[1]!.cells.map((cell) => cell.heightPx)).toEqual([undefined, undefined]);
  const capped = fitRows(withRowHeight(leftSplit, 900), 800, 900, 12);
  expect(capped.columns[1]!.cells.map((cell) => cell.heightPx)).toEqual([900, 900]);
});

it("nests a top/bottom split inside one side of a left/right split without flattening the cell", () => {
  const layout = stripLayout(["left", "rightTop", "rightBottom"]);
  const sideBySide = dockPane(layout, "rightTop", "left", "right");
  const nested = dockPane(sideBySide, "rightBottom", "rightTop", "below");
  assertOnirigiriLayout(nested);
  expect(columnsOf(nested)).toEqual([["left", "rightTop", "rightBottom"]]);
  expect(nested.columns[0]!.splitTree).toEqual({
    kind: "split",
    axis: "horizontal",
    weight: 1,
    children: [
      { kind: "pane", paneId: "left", weight: 1 },
      {
        kind: "split",
        axis: "vertical",
        weight: 1,
        children: [
          { kind: "pane", paneId: "rightTop", weight: 1 },
          { kind: "pane", paneId: "rightBottom", weight: 1 },
        ],
      },
    ],
  });
  const pruned = dockPane(nested, "rightBottom", "left", "new-column");
  expect(pruned.columns[0]!.splitTree).toEqual({
    kind: "split",
    axis: "horizontal",
    weight: 1,
    children: [
      { kind: "pane", paneId: "left", weight: 1 },
      { kind: "pane", paneId: "rightTop", weight: 1 },
    ],
  });
});

it("keeps a thread column in its sidebar slot when a draft tab splits into it", () => {
  const base = stripLayout([
    "thread:e:draft",
    "thread:e:first",
    "thread:e:target",
    "thread:e:last",
  ]);
  const fresh = {
    ...base,
    panes: base.panes.map((pane) =>
      pane.paneId === "thread:e:draft" ? { ...pane, surfaceKind: "draft" } : pane,
    ),
  };
  const split = dockPane(fresh, "thread:e:draft", "thread:e:target", "left");
  const reconciled = reconcilePaneLayout(fresh, split, "thread:e:draft", 0, "group-rows");
  expect(columnsOf(reconciled)).toEqual([
    ["thread:e:first"],
    ["thread:e:draft", "thread:e:target"],
    ["thread:e:last"],
  ]);
});

it("keeps a draft-hosted tab group in its sidebar slot when a sibling draft tab splits out of it", () => {
  const base = stripLayout([
    "thread:e:detached-draft",
    "thread:e:first",
    "thread:e:host-draft",
    "thread:e:last",
  ]);
  const fresh = {
    ...base,
    panes: base.panes.map((pane) =>
      pane.paneId === "thread:e:detached-draft" || pane.paneId === "thread:e:host-draft"
        ? { ...pane, surfaceKind: "draft" }
        : pane,
    ),
  };
  const split = dockPane(fresh, "thread:e:detached-draft", "thread:e:host-draft", "left");
  const reconciled = reconcilePaneLayout(fresh, split, "thread:e:detached-draft", 0, "group-rows");
  expect(columnsOf(reconciled)).toEqual([
    ["thread:e:first"],
    ["thread:e:detached-draft", "thread:e:host-draft"],
    ["thread:e:last"],
  ]);
});

it("keeps a new empty pane to the right of a draft in group-rows instead of swapping them", () => {
  const before = stripLayout(["thread:e:a", "thread:e:b", "thread:e:draft"]);
  const current = {
    ...before,
    panes: before.panes.map((p) =>
      p.paneId === "thread:e:draft" ? { ...p, surfaceKind: "draft" } : p,
    ),
  };
  const freshBase = stripLayout(["thread:e:a", "thread:e:b", "tool-empty", "thread:e:draft"]);
  const fresh = {
    ...freshBase,
    panes: freshBase.panes.map((p) =>
      p.paneId === "thread:e:draft"
        ? { ...p, surfaceKind: "draft" }
        : p.paneId === "tool-empty"
          ? { ...p, surfaceKind: "empty" }
          : p,
    ),
  };
  const first = reconcilePaneLayout(fresh, current, "thread:e:draft", 0, "group-rows");
  const placed = placePane(
    first,
    "tool-empty",
    { plane: 0, slot: 3 },
    {
      focusPaneId: "thread:e:draft",
      inserted: true,
    },
  );
  const final = reconcilePaneLayout(fresh, placed, "thread:e:draft", 0, "group-rows");
  expect(columnsOf(final)).toEqual([
    ["thread:e:a"],
    ["thread:e:b"],
    ["thread:e:draft"],
    ["tool-empty"],
  ]);
});

it("ripples remaining panes left on each row when single or multiple panes are removed", () => {
  const layout = layoutFor([
    pane("a", 0, 0),
    pane("b", 0, 1),
    pane("c", 0, 2),
    pane("d", 0, 3),
    pane("e", 0, 4),
    pane("f", 1, 0),
    pane("g", 1, 1),
  ]);
  const single = rippleRemovedSlots(layout, [{ planeIndex: 0, slotIndex: 1 }], "group-rows");
  const singleSlots = Object.fromEntries(
    single.columns.map((c) => [c.cells[0]!.paneId!, [c.planeIndex, c.slotIndex ?? c.index]]),
  );
  expect(singleSlots).toEqual({
    a: [0, 0],
    c: [0, 1],
    d: [0, 2],
    e: [0, 3],
    f: [1, 0],
    g: [1, 1],
  });
  const multi = rippleRemovedSlots(
    layout,
    [
      { planeIndex: 0, slotIndex: 1 },
      { planeIndex: 0, slotIndex: 1 },
      { planeIndex: 0, slotIndex: 3 },
    ],
    "group-rows",
  );
  const multiSlots = Object.fromEntries(
    multi.columns.map((c) => [c.cells[0]!.paneId!, [c.planeIndex, c.slotIndex ?? c.index]]),
  );
  expect(multiSlots).toEqual({
    a: [0, 0],
    c: [0, 1],
    e: [0, 2],
    f: [1, 0],
    g: [1, 1],
  });
});

const withRowHeight = (layout: ReturnType<typeof stripLayout>, heightPx: number) => ({
  ...layout,
  columns: layout.columns.map((column) => ({
    ...column,
    cells: column.cells.map((cell) => ({ ...cell, heightPx })),
  })),
});

it("divides a row's height among a split's cells, keeps heights that fit and shrinks ones that do not", () => {
  const split = placePaneInSplit(stripLayout(["a", "b", "c"]), "b", below("a"));
  const fitted = fitRows(split, 1000, 1000, 10);
  assertOnirigiriLayout(fitted);
  expect(fitted.columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([495, 495]);
  expect(fitted.columns[1]!.cells[0]!.heightPx).toBeUndefined();
  expect(fitRows(fitted, 1000, 1000, 10)).toBe(fitted);

  const resized = {
    ...split,
    columns: split.columns.map((column, index) =>
      index === 0
        ? { ...column, cells: [{ ...column.cells[0]!, heightPx: 690 }, column.cells[1]!] }
        : column,
    ),
  };
  expect(fitRows(resized, 1000, 1000, 10).columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([
    690, 300,
  ]);

  const stale = {
    ...split,
    columns: split.columns.map((column, index) =>
      index === 0
        ? { ...column, cells: column.cells.map((cell) => ({ ...cell, heightPx: 990 })) }
        : column,
    ),
  };
  expect(fitRows(stale, 1000, 1000, 10).columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([
    495, 495,
  ]);
});

it("fits a split to a row the user resized, whether it joins the row or is alone in it", () => {
  const row = withRowHeight(stripLayout(["a", "b", "c"]), 500);
  const split = fitRows(placePaneInSplit(row, "b", below("a"), 10), 1000, 1000, 10);
  expect(split.columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([245, 245]);
  expect(split.columns[1]!.cells[0]!.heightPx).toBe(500);

  const alone = withRowHeight(stripLayout(["a", "b"]), 500);
  const stacked = placePaneInSplit(alone, "b", below("a"), 10);
  expect(stacked.columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([245, 245]);
  expect(fitRows(stacked, 1000, 1000, 10)).toBe(stacked);
});

it("gives a split's last pane the row's height when the other pane leaves", () => {
  const split = fitRows(
    placePaneInSplit(stripLayout(["a", "b", "c"]), "b", below("a"), 10),
    1000,
    1000,
    10,
  );
  const closed = reconcilePaneLayout(
    layoutFor([pane("a", 0, 0), pane("c", 0, 1)]),
    split,
    null,
    10,
  );
  expect(columnsOf(closed)).toEqual([["a"], ["c"]]);
  expect(
    fitRows(closed, 1000, 1000, 10).columns.map((column) => column.cells[0]!.heightPx),
  ).toEqual([undefined, undefined]);

  const short = fitRows(
    placePaneInSplit(withRowHeight(stripLayout(["a", "b", "c"]), 500), "b", below("a"), 10),
    1000,
    1000,
    10,
  );
  const moved = replacePane(short, "c", "b", 10);
  expect(columnsOf(moved)).toEqual([["a"], ["b"]]);
  expect(moved.columns.map((column) => column.cells[0]!.heightPx)).toEqual([500, 500]);

  const stuck = {
    ...stripLayout(["a", "b"]),
  };
  stuck.columns = stuck.columns.map((column, index) =>
    index === 0 ? { ...column, cells: [{ ...column.cells[0]!, heightPx: 416 }] } : column,
  );
  expect(fitRows(stuck, 1000, 1000, 10).columns.map((column) => column.cells[0]!.heightPx)).toEqual(
    [undefined, undefined],
  );
});

it.each(["group-rows", "group-columns"] as const)(
  "moves chats to their new group and preserves selection in %s",
  (mode) => {
    const make = (groups: string[][]) => {
      const panes = groups.flatMap((group, i) =>
        group.map((name, j) => (mode === "group-columns" ? pane(name, j, i) : pane(name, i, j))),
      );
      const { scene, cursor } = createWorkspaceScene({ gridAxes: "spatial", panes });
      return serializeWorkspaceLayout(scene, cursor);
    };
    const original = make([["a", "b"], ["c"]]);
    const fresh = make([["a"], ["c", "b"], ["d"]]);
    const layout = reconcilePaneLayout(fresh, original, "b", 0, mode);
    assertOnirigiriLayout(layout);
    const positions = (value: typeof layout) =>
      threadLayoutPositions(value).sort((a, b) => a.paneId.localeCompare(b.paneId));
    expect(positions(layout)).toEqual(positions(fresh));
    expect(layout.cursor).toEqual({ column: 1, row: 1, split: 0 });
  },
);

it.each(["group-rows", "group-columns"] as const)(
  "preserves split cells when an earlier group disappears in %s",
  (mode) => {
    const at = (name: string, group: number, pos: number) =>
      mode === "group-rows" ? pane(name, group, pos) : pane(name, pos, group);
    const before = layoutFor([
      at("removed", 0, 0),
      { ...at("first", 1, 0), columnId: "stack", weight: 1 },
      { ...at("second", 1, 0), columnId: "stack", weight: 3 },
      at("third", 1, 1),
      at("last", 2, 0),
    ]);
    const fresh = layoutFor([
      at("first", 0, 0),
      at("second", 0, 1),
      at("third", 0, 2),
      at("last", 1, 0),
    ]);
    const restored = reconcilePaneLayout(fresh, before, "second", 0, mode);
    assertOnirigiriLayout(restored);
    expect(restored.columns[0]?.cells).toEqual(
      before.columns.find((col) => col.columnId === "stack")?.cells,
    );
    expect(restored.cursor).toEqual({ row: 0, column: 0, split: 1 });
    expect(restored.columns.map((col) => [col.planeIndex, col.slotIndex, col.index])).toEqual([
      [0, 0, 0],
      [0, 1, 1],
      [1, 0, 2],
    ]);
  },
);

it("keeps a split when two groups merge into the same slot", () => {
  const before = layoutFor([
    pane("joining", 0, 0),
    { ...pane("a", 1, 0), columnId: "a-b" },
    { ...pane("b", 1, 0), columnId: "a-b" },
  ]);
  const fresh = layoutFor([pane("joining", 0, 0), pane("a", 0, 1), pane("b", 0, 2)]);
  const after = reconcilePaneLayout(fresh, before, "b", 0, "group-rows");
  assertOnirigiriLayout(after);
  expect(after.columns.map((col) => col.cells.map((cell) => cell.paneId))).toEqual([
    ["joining"],
    ["a", "b"],
  ]);
  expect(after.cursor).toEqual({ row: 0, column: 1, split: 1 });
});

it.each(["group-rows", "group-columns"] as const)(
  "updates stale group rows while preserving spatial order within each group in %s",
  (mode) => {
    const at = (name: string, group: number, pos: number) =>
      mode === "group-rows" ? pane(name, group, pos) : pane(name, pos, group);
    const saved = layoutFor([at("last", 0, 0), at("b", 1, 0), at("a", 1, 1)]);
    const fresh = layoutFor([at("a", 0, 0), at("b", 0, 1), at("last", 1, 0)]);
    const restored = reconcilePaneLayout(fresh, saved, "a", 0, mode);
    assertOnirigiriLayout(restored);
    const expected = layoutFor([at("b", 0, 0), at("a", 0, 1), at("last", 1, 0)]);
    expect(threadLayoutPositions(restored)).toEqual(
      threadLayoutPositions(expected).sort((a, b) => a.plane - b.plane || a.slot - b.slot),
    );
    expect(restored.cursor).toEqual(
      mode === "group-rows" ? { row: 0, column: 1, split: 0 } : { row: 1, column: 0, split: 0 },
    );
  },
);

it("leaves a manually detached pane above its project on reload", () => {
  const saved = layoutFor([pane("detached", 0, 0), pane("a", 1, 0), pane("b", 2, 0)]);
  for (const column of saved.columns) column.planeIndex--;
  const fresh = layoutFor([pane("a", 0, 0), pane("b", 1, 0), pane("detached", 1, 1)]);
  const restored = reconcilePaneLayout(fresh, saved, "detached", 0, "freeform");
  assertOnirigiriLayout(restored);
  expect(threadLayoutPositions(restored)).toEqual(threadLayoutPositions(saved));
  expect(restored.cursor).toEqual({ row: -1, column: 0, split: 0 });
});

it("fits every row to one grid slot and shares the same space between splits", () => {
  const split = placePaneInSplit(stripLayout(["a", "b", "c"]), "b", below("a"));
  const layout = fitRows(withRowHeight(split, 200), 420, 420, 8, true);
  expect(layout.columns[0]!.cells.map((cell) => cell.heightPx)).toEqual([206, 206]);
  expect(layout.columns[1]!.cells[0]!.heightPx).toBeUndefined();
  expect(fitRows(layout, 420, 420, 8, true)).toBe(layout);
});

it("keeps uniform rows stable and restores independent manual heights per lane", () => {
  const base = layoutFor([pane("a", 0, 0), pane("b", 0, 1), pane("c", 1, 0)]);
  expect(fitRows(base, 500, 800, 8, true)).toBe(base);
  const manual = withRowHeight(base, 300);
  manual.columns[0]!.cells[0]!.heightPx = 510;
  const fitted = fitRows(manual, 500, 800, 8);
  expect(fitted.columns.map((column) => column.cells[0]!.heightPx)).toEqual([510, 510, 300]);
});

it("preserves nested split-tree axis in splitPlacementOf", () => {
  const base = layoutFor([pane("a", 0, 0), pane("b", 0, 1), pane("c", 0, 2)]);
  const splitV = placePaneInSplit(base, "b", { anchorPaneId: "a", position: "below" });
  const splitH = placePaneInSplit(splitV, "c", { anchorPaneId: "b", position: "right" });
  expect(splitPlacementOf(splitH, "c")).toEqual({ anchorPaneId: "b", position: "right" });
  expect(splitPlacementOf(splitH, "b")).toEqual({ anchorPaneId: "c", position: "left" });
});

it("avoids duplicate splitTree leaves when replacePane replaces within the same column", () => {
  const base = layoutFor([pane("a", 0, 0), pane("b", 0, 1), pane("c", 0, 2)]);
  const splitV = placePaneInSplit(base, "b", { anchorPaneId: "a", position: "below" });
  const splitH = placePaneInSplit(splitV, "c", { anchorPaneId: "b", position: "right" });
  const replaced = replacePane(splitH, "b", "c");
  assertOnirigiriLayout(replaced);
  const col = replaced.columns[0]!;
  expect(col.cells.map((cell) => cell.paneId)).toEqual(["a", "c"]);
});
