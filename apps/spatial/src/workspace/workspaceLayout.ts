import {
  assertOnirigiriLayout,
  type OnirigiriLayout,
  type WorkspaceColumn,
  type WorkspaceSplitNode,
} from "@riteofstring/onirigiri";
import type { ChatTabGroups } from "./chatTabs";
import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

export const isStripMode = (mode: string | null): mode is "strip" | "group-strip" =>
  mode === "strip" || mode === "group-strip";
export const isGroupGrid = (mode: string | null): mode is "group-rows" | "group-columns" =>
  mode === "group-rows" || mode === "group-columns";
export const usesSidebarGroups = (mode: WorkspaceLayoutMode) =>
  isGroupGrid(mode) || mode === "group-strip";

export function readPaneLayout(mode: WorkspaceLayoutMode): OnirigiriLayout | null {
  try {
    const layout = JSON.parse(
      localStorage.getItem(`onirigiri-t3:layout:${mode}`) ?? "null",
    ) as OnirigiriLayout;
    assertOnirigiriLayout(layout);
    return layout.id === "onirigiri-t3" ? layout : null;
  } catch {
    return null;
  }
}

export function writePaneLayout(mode: WorkspaceLayoutMode, layout: OnirigiriLayout) {
  try {
    localStorage.setItem(`onirigiri-t3:layout:${mode}`, JSON.stringify(layout));
  } catch {}
}

export function createPaneLayoutPersistence(mode: WorkspaceLayoutMode) {
  let pending: OnirigiriLayout | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (pending) writePaneLayout(mode, pending);
    pending = null;
  };
  return {
    save(layout: OnirigiriLayout) {
      pending = layout;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, 200);
    },
    flush,
  };
}

const slot = (column: WorkspaceColumn) => column.slotIndex ?? column.index;
type Cell = WorkspaceColumn["cells"][number];

const columnOrder = (a: WorkspaceColumn, b: WorkspaceColumn) =>
  a.planeIndex - b.planeIndex || slot(a) - slot(b);
const sortColumns = (columns: readonly WorkspaceColumn[]) =>
  columns.toSorted(columnOrder).map((column, index) => ({ ...column, index }));
const findColumn = (columns: readonly WorkspaceColumn[], paneId: string) =>
  columns.find((column) => column.cells.some((cell) => cell.paneId === paneId));
const findSingleColumn = (columns: readonly WorkspaceColumn[], paneId: string | null | undefined) =>
  columns.find((column) => column.cells.length === 1 && column.cells[0]!.paneId === paneId);
const shiftSlot = (column: WorkspaceColumn, plane: number, from: number, delta: number) =>
  column.planeIndex === plane && slot(column) >= from
    ? { ...column, slotIndex: slot(column) + delta }
    : column;

function uniqueColumnId(ids: Set<string>, paneId: string): string {
  let id = `spatial:${paneId}`;
  for (let suffix = 1; ids.has(id); suffix += 1) id = `spatial:${paneId}:${suffix}`;
  ids.add(id);
  return id;
}

type SplitNode = NonNullable<WorkspaceColumn["splitTree"]>;

function isTreeColumn(column: Pick<WorkspaceColumn, "splitAxis" | "splitTree" | "cells">): boolean {
  return (
    Boolean(column.splitTree) || (column.splitAxis === "horizontal" && column.cells.length > 1)
  );
}

function splitTreeForColumn(column: WorkspaceColumn): SplitNode | null {
  if (column.splitTree) return column.splitTree;
  const leaves: SplitNode[] = [];
  for (const cell of column.cells) {
    if (cell.paneId !== null)
      leaves.push({ kind: "pane", paneId: cell.paneId, weight: cell.weight });
  }
  if (leaves.length === 0) return null;
  if (leaves.length === 1) return leaves[0]!;
  return {
    kind: "split",
    axis: column.splitAxis === "horizontal" ? "horizontal" : "vertical",
    weight: 1,
    children: leaves,
  };
}

function insertIntoSplitTree(
  node: SplitNode,
  anchorPaneId: string,
  paneId: string,
  position: "above" | "below" | "left" | "right",
): SplitNode {
  const axis = position === "left" || position === "right" ? "horizontal" : "vertical";
  const after = position === "below" || position === "right";
  if (node.kind === "pane") {
    if (node.paneId !== anchorPaneId) return node;
    const inserted: SplitNode = { kind: "pane", paneId, weight: 1 };
    const anchorLeaf: SplitNode = { ...node, weight: 1 };
    return {
      kind: "split",
      axis,
      weight: node.weight,
      children: after ? [anchorLeaf, inserted] : [inserted, anchorLeaf],
    };
  }
  if (node.axis === axis) {
    const directIndex = node.children.findIndex(
      (child) => child.kind === "pane" && child.paneId === anchorPaneId,
    );
    if (directIndex !== -1) {
      const target = node.children[directIndex]!;
      const children = [...node.children];
      children.splice(after ? directIndex + 1 : directIndex, 0, {
        kind: "pane",
        paneId,
        weight: target.weight,
      });
      return { ...node, children };
    }
  }
  let changed = false;
  const children = node.children.map((child) => {
    const next = insertIntoSplitTree(child, anchorPaneId, paneId, position);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...node, children } : node;
}

function pruneSplitTree(node: SplitNode, livePaneIds: ReadonlySet<string>): SplitNode | null {
  if (node.kind === "pane") return livePaneIds.has(node.paneId) ? node : null;
  const children: SplitNode[] = [];
  for (const child of node.children) {
    const pruned = pruneSplitTree(child, livePaneIds);
    if (pruned) children.push(pruned);
  }
  if (children.length === 0) return null;
  if (children.length === 1) return { ...children[0]!, weight: node.weight };
  return { ...node, children };
}

function replaceInSplitTree(node: SplitNode, fromPaneId: string, toPaneId: string): SplitNode {
  if (node.kind === "pane") {
    return node.paneId === fromPaneId ? { ...node, paneId: toPaneId } : node;
  }
  let changed = false;
  const children = node.children.map((child) => {
    const next = replaceInSplitTree(child, fromPaneId, toPaneId);
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...node, children } : node;
}

function splitTreeMetadata(
  tree: SplitNode | null,
): Pick<WorkspaceColumn, "splitAxis" | "splitTree"> {
  if (!tree || tree.kind === "pane") return {};
  if (tree.axis === "vertical" && tree.children.every((child) => child.kind === "pane")) {
    return {};
  }
  if (tree.axis === "horizontal" && tree.children.every((child) => child.kind === "pane")) {
    return { splitAxis: "horizontal", splitTree: tree };
  }
  return { splitTree: tree };
}

function stripSplitMeta(column: WorkspaceColumn): WorkspaceColumn {
  const { splitAxis: _axis, splitTree: _tree, ...rest } = column;
  return rest;
}

function columnHeight(
  cells: readonly Cell[],
  rowGap: number,
  treeSized = false,
): number | undefined {
  if (cells.some((cell) => cell.heightPx === undefined)) return undefined;
  if (treeSized) return Math.max(...cells.map((cell) => cell.heightPx!));
  return cells.reduce((sum, cell) => sum + cell.heightPx!, 0) + rowGap * (cells.length - 1);
}

function distributeHeights(wanted: readonly number[], available: number): number[] {
  const total = wanted.reduce((sum, v) => sum + v, 0);
  const heights = wanted.map((v) => Math.floor(total > 0 ? (v * available) / total : 0));
  heights[heights.length - 1]! += available - heights.reduce((sum, v) => sum + v, 0);
  return heights;
}

function fillHeight(
  cells: readonly Cell[],
  height: number | undefined,
  rowGap: number,
  treeSized = false,
): Cell[] {
  const open = cells.map(({ heightPx: _, ...cell }) => cell);
  if (height === undefined) return open;
  if (treeSized) return open.map((cell) => ({ ...cell, heightPx: height }));
  const available = Math.max(0, height - rowGap * (cells.length - 1));
  const heights = distributeHeights(
    open.map((cell) => cell.weight ?? 1),
    available,
  );
  return open.map((cell, i) => ({ ...cell, heightPx: heights[i]! }));
}

function withCells(
  column: WorkspaceColumn,
  cells: readonly Cell[],
  rowGap: number,
): WorkspaceColumn {
  const wasTree = isTreeColumn(column);
  const liveIds = new Set(
    cells.map((cell) => cell.paneId).filter((id): id is string => id !== null),
  );
  const existingTree = splitTreeForColumn(column);
  const prunedTree = existingTree ? pruneSplitTree(existingTree, liveIds) : null;
  const meta = splitTreeMetadata(prunedTree);
  const nextTree = Boolean(meta.splitTree) || (meta.splitAxis === "horizontal" && cells.length > 1);
  const base = { ...stripSplitMeta(column), ...meta };
  if (cells.length === column.cells.length) return { ...base, cells: [...cells] };
  return {
    ...base,
    cells: fillHeight(cells, columnHeight(column.cells, rowGap, wasTree), rowGap, nextTree),
  };
}

function transpose(layout: OnirigiriLayout): OnirigiriLayout {
  return {
    ...layout,
    columns: sortColumns(
      layout.columns.map((c) => ({ ...c, planeIndex: slot(c), slotIndex: c.planeIndex })),
    ),
    cursor: { ...layout.cursor, column: layout.cursor.row, row: layout.cursor.column },
  };
}

function columnsByRow(columns: WorkspaceColumn[]) {
  const rows = new Map<number, WorkspaceColumn[]>();
  for (const column of columns) {
    const row = rows.get(column.planeIndex);
    if (row) row.push(column);
    else rows.set(column.planeIndex, [column]);
  }
  return rows;
}

function orderSidebarColumns(
  columns: WorkspaceColumn[],
  desiredSlots: ReadonlyMap<string | null, number>,
  freeIds?: ReadonlySet<string>,
) {
  for (const row of columnsByRow(columns).values()) {
    const anchored = (c: WorkspaceColumn) =>
      freeIds
        ? c.cells.filter((cell) => cell.paneId !== null && !freeIds.has(cell.paneId))
        : c.cells;
    const sidebar = row.filter((c) => anchored(c).length > 0);
    const slots = sidebar.map(slot).sort((a, b) => a - b);
    const rank = (c: WorkspaceColumn) =>
      Math.min(...anchored(c).map((cell) => desiredSlots.get(cell.paneId) ?? Infinity));
    sidebar.sort((a, b) => rank(a) - rank(b));
    sidebar.forEach((c, i) => {
      c.slotIndex = slots[i]!;
    });
  }
}

function alignGroupRows(
  fresh: OnirigiriLayout,
  current: OnirigiriLayout,
  rowGap: number,
  mode: WorkspaceLayoutMode,
  stripGroups?: ReadonlyMap<string, string | null>,
) {
  const destinations = new Map<string | null, number>();
  const desiredSlots = new Map<string | null, number>();
  const freeIds = new Set(
    fresh.panes
      .filter((pane) => pane.surfaceKind === "draft" || pane.surfaceKind === "empty")
      .map((pane) => pane.paneId),
  );
  for (const column of fresh.columns) {
    for (const { paneId } of column.cells) {
      destinations.set(paneId, column.planeIndex);
      desiredSlots.set(paneId, slot(column));
    }
  }
  const occupied = new Map<number, Set<number>>();
  const aligned: WorkspaceColumn[] = [];
  for (const column of current.columns) {
    const first = column.cells.find((c) => c.paneId !== null && destinations.has(c.paneId));
    if (!first) continue;
    const planeIndex = destinations.get(first.paneId)!;
    const taken = occupied.get(planeIndex) ?? new Set<number>();
    occupied.set(planeIndex, taken);
    let slotIndex = slot(column);
    while (taken.has(slotIndex)) slotIndex++;
    taken.add(slotIndex);
    const group = stripGroups?.get(first.paneId!);
    const cells = column.cells.filter(
      (c) =>
        c.paneId === null ||
        (destinations.get(c.paneId) === planeIndex && stripGroups?.get(c.paneId) === group),
    );
    aligned.push({ ...withCells(column, cells, rowGap), planeIndex, slotIndex });
  }
  if (mode === "group-strip" || stripGroups) orderSidebarColumns(aligned, desiredSlots, freeIds);
  return aligned;
}

function cursorOn(columns: readonly WorkspaceColumn[], paneId: string) {
  const column = findColumn(columns, paneId);
  return column
    ? {
        column: slot(column),
        row: column.planeIndex,
        split: column.cells.findIndex((cell) => cell.paneId === paneId),
      }
    : null;
}

function cursorPaneId(layout: OnirigiriLayout): string | null {
  const column = layout.columns.find(
    (c) => c.planeIndex === layout.cursor.row && slot(c) === layout.cursor.column,
  );
  return column?.cells[layout.cursor.split]?.paneId ?? null;
}

function withColumns(layout: OnirigiriLayout, columns: WorkspaceColumn[], focusPaneId: string) {
  const ordered = sortColumns(columns);
  const owner = new Map(
    ordered.flatMap((c) => c.cells.map((cell) => [cell.paneId, c.columnId] as const)),
  );
  return {
    ...layout,
    columns: ordered,
    panes: layout.panes.map((pane) => ({
      ...pane,
      columnId: owner.get(pane.paneId) ?? pane.columnId,
    })),
    cursor: cursorOn(ordered, focusPaneId) ?? layout.cursor,
  };
}

export function restoreChatTabSlots(
  saved: OnirigiriLayout,
  groups: ChatTabGroups,
  fresh: OnirigiriLayout,
): OnirigiriLayout {
  if (!groups.length) return saved;
  const shown = new Set(fresh.panes.map((p) => p.paneId));
  const previous = new Set(saved.panes.map((p) => p.paneId));
  let layout = saved;
  for (const { hostId, tabs } of groups) {
    const current = tabs.find((tab) => shown.has(tab.id));
    if (!current) continue;
    const from = [hostId, current.id, ...tabs.map((t) => t.id)].find((id) => previous.has(id));
    if (from && from !== current.id) layout = replacePane(layout, from, current.id);
  }
  return layout;
}

export function reconcilePaneLayout(
  fresh: OnirigiriLayout,
  current: OnirigiriLayout,
  focusedPaneId?: string | null,
  rowGap = 0,
  mode: WorkspaceLayoutMode = "freeform",
  stripGroups?: ReadonlyMap<string, string | null>,
  beside?: ReadonlyMap<string, string>,
): OnirigiriLayout {
  if (mode === "group-columns") {
    return transpose(
      reconcilePaneLayout(
        transpose(fresh),
        transpose(current),
        focusedPaneId,
        rowGap,
        "group-rows",
        undefined,
        beside,
      ),
    );
  }
  const grouped = usesSidebarGroups(mode);
  const liveIds = new Set(grouped ? [] : fresh.panes.map((p) => p.paneId));
  const columns = grouped
    ? alignGroupRows(fresh, current, rowGap, mode, stripGroups)
    : current.columns
        .map((c) =>
          withCells(
            c,
            c.cells.filter((cell) => cell.paneId === null || liveIds.has(cell.paneId)),
            rowGap,
          ),
        )
        .filter((c) => c.cells.length > 0);
  const ownerByPane = new Map<string | null, WorkspaceColumn>();
  const lastSlot = new Map<number, number>();
  const rowHeight = new Map<number, number>();
  const register = (column: WorkspaceColumn) => {
    const row = column.planeIndex;
    lastSlot.set(row, Math.max(lastSlot.get(row) ?? -Infinity, slot(column)));
    if (column.cells.length === 1 && column.cells[0]!.heightPx !== undefined && !rowHeight.has(row))
      rowHeight.set(row, column.cells[0]!.heightPx);
    for (const { paneId } of column.cells) ownerByPane.set(paneId, column);
  };
  for (const column of columns) register(column);
  let rows: ReturnType<typeof columnsByRow> | undefined;
  const columnIds = new Set(columns.map((c) => c.columnId));

  for (const source of fresh.columns) {
    if (source.cells.every((c) => c.paneId === null || ownerByPane.has(c.paneId))) continue;
    const neighbor = (step: 1 | -1) => {
      if (!grouped) return;
      if (!rows) {
        rows = columnsByRow(fresh.columns);
        for (const row of rows.values()) row.sort((a, b) => slot(a) - slot(b));
      }
      const row = rows.get(source.planeIndex)!;
      for (let i = row.indexOf(source) + step; row[i]; i += step) {
        const cells = row[i]!.cells;
        for (let j = 0; j < cells.length; j++) {
          const owner = ownerByPane.get(cells.at(step === 1 ? j : -1 - j)!.paneId);
          if (owner) return owner;
        }
      }
    };
    for (const cell of source.cells) {
      if (cell.paneId === null || ownerByPane.has(cell.paneId)) continue;
      const ownerId = beside?.get(cell.paneId);
      const previous = (ownerId && ownerByPane.get(ownerId)) || neighbor(-1);
      const anchor = previous ?? neighbor(1);
      const planeIndex = anchor?.planeIndex ?? source.planeIndex;
      let slotIndex = anchor ? slot(anchor) + (previous ? 1 : 0) : slot(source);
      const last = lastSlot.get(planeIndex);
      if (last !== undefined && slotIndex <= last) {
        const occupied = new Set(columns.filter((c) => c.planeIndex === planeIndex).map(slot));
        if (anchor && (!ownerId || occupied.has(slotIndex))) {
          for (const c of columns) {
            if (c.planeIndex === planeIndex && slot(c) >= slotIndex) c.slotIndex = slot(c) + 1;
          }
          lastSlot.set(planeIndex, last + 1);
        } else {
          while (occupied.has(slotIndex)) slotIndex++;
        }
      }
      const heightPx =
        cell.heightPx ??
        (anchor?.cells.length === 1 ? anchor.cells[0]!.heightPx : undefined) ??
        rowHeight.get(planeIndex);
      const added = {
        ...source,
        columnId: uniqueColumnId(columnIds, cell.paneId),
        cells: [heightPx === undefined ? { ...cell } : { ...cell, heightPx }],
        planeIndex,
        slotIndex,
      };
      columns.push(added);
      register(added);
    }
  }
  const ordered = sortColumns(columns);
  const selectedId = focusedPaneId ?? cursorPaneId(current);
  return {
    ...fresh,
    columns: ordered,
    panes: fresh.panes.map((pane) => ({
      ...pane,
      columnId: ownerByPane.get(pane.paneId)!.columnId,
    })),
    cursor: (selectedId ? cursorOn(ordered, selectedId) : null) ?? current.cursor,
  };
}

export function threadLayoutPositions(layout: OnirigiriLayout) {
  const threadIds = new Set(
    layout.panes.filter((p) => p.surfaceKind === "thread").map((p) => p.paneId),
  );
  return layout.columns.flatMap((c) =>
    c.cells.flatMap((cell) =>
      cell.paneId !== null && threadIds.has(cell.paneId)
        ? [{ paneId: cell.paneId, plane: c.planeIndex, slot: slot(c) }]
        : [],
    ),
  );
}

export interface PanePlacement {
  readonly plane: number;
  readonly slot: number;
  readonly matchPaneId?: string | null;
  readonly heightPx?: number | null;
  readonly inserted?: boolean;
}

export interface RemovedColumnSlot {
  readonly planeIndex: number;
  readonly slotIndex: number;
}

export function rippleRemovedSlots(
  layout: OnirigiriLayout,
  removed: readonly RemovedColumnSlot[],
  mode: WorkspaceLayoutMode = "freeform",
): OnirigiriLayout {
  if (removed.length === 0) return layout;
  if (mode === "group-columns") {
    const transposedRemoved = removed.map(({ planeIndex, slotIndex }) => ({
      planeIndex: slotIndex,
      slotIndex: planeIndex,
    }));
    return transpose(rippleRemovedSlots(transpose(layout), transposedRemoved, "group-rows"));
  }
  const removedByPlane = new Map<number, Set<number>>();
  for (const { planeIndex, slotIndex } of removed) {
    let set = removedByPlane.get(planeIndex);
    if (!set) {
      set = new Set();
      removedByPlane.set(planeIndex, set);
    }
    set.add(slotIndex);
  }
  let changed = false;
  const columns = layout.columns.flatMap((column) => {
    const slots = removedByPlane.get(column.planeIndex);
    if (!slots) return [column];
    const currentSlot = slot(column);
    if (slots.has(currentSlot)) {
      changed = true;
      return [];
    }
    let shift = 0;
    for (const removedSlot of slots) {
      if (removedSlot < currentSlot) shift += 1;
    }
    if (shift === 0) return [column];
    changed = true;
    return [{ ...column, slotIndex: currentSlot - shift }];
  });
  if (!changed) return layout;
  const cursorPlaneSlots = removedByPlane.get(layout.cursor.row);
  let cursorShift = 0;
  if (cursorPlaneSlots) {
    for (const removedSlot of cursorPlaneSlots) {
      if (removedSlot < layout.cursor.column) cursorShift += 1;
    }
  }
  return {
    ...layout,
    columns: sortColumns(columns),
    cursor: { ...layout.cursor, column: Math.max(0, layout.cursor.column - cursorShift) },
  };
}

export function placePane(
  layout: OnirigiriLayout,
  paneId: string,
  placement: PanePlacement,
  {
    focusPaneId = paneId,
    inserted = true,
  }: { focusPaneId?: string | null; inserted?: boolean } = {},
): OnirigiriLayout {
  const moving = findSingleColumn(layout.columns, paneId);
  if (!moving) return layout;
  const rest = layout.columns
    .filter((c) => c !== moving)
    .map((c) =>
      inserted
        ? shiftSlot(c, moving.planeIndex, slot(moving) + 1, -1)
        : { ...c, slotIndex: slot(c) },
    );
  const offset = Math.max(0, -placement.slot);
  const rowOffset = Math.max(0, -placement.plane);
  const target = placement.slot + offset;
  const plane = placement.plane + rowOffset;
  const occupied = rest.some(
    (c) => c.planeIndex === placement.plane && slot(c) + offset === target,
  );
  const shifted = rest.map((c) => {
    const moved = { ...c, planeIndex: c.planeIndex + rowOffset, slotIndex: slot(c) + offset };
    return occupied ? shiftSlot(moved, plane, target, 1) : moved;
  });
  const match = findSingleColumn(layout.columns, placement.matchPaneId);
  const heightPx =
    placement.heightPx !== undefined
      ? (placement.heightPx ?? undefined)
      : match
        ? match.cells[0]!.heightPx
        : moving.cells[0]!.heightPx;
  const { heightPx: _, ...cell } = moving.cells[0]!;
  const columns = sortColumns([
    ...shifted,
    {
      ...moving,
      cells: [heightPx === undefined ? cell : { ...cell, heightPx }],
      planeIndex: plane,
      slotIndex: target,
    },
  ]);
  const col = layout.cursor.column + offset;
  const row = layout.cursor.row + rowOffset;
  return {
    ...layout,
    columns,
    cursor: (focusPaneId ? cursorOn(columns, focusPaneId) : null) ?? {
      ...layout.cursor,
      row,
      column: col + (occupied && row === plane && col >= target ? 1 : 0),
    },
  };
}

export interface SplitPlacement {
  readonly anchorPaneId: string;
  readonly position: "above" | "below" | "left" | "right";
}

function firstLeafPaneId(node: WorkspaceSplitNode): string | null {
  if (node.kind === "pane") return node.paneId;
  for (const child of node.children) {
    const found = firstLeafPaneId(child);
    if (found) return found;
  }
  return null;
}

function splitPlacementInTree(node: WorkspaceSplitNode, paneId: string): SplitPlacement | null {
  if (node.kind === "pane") return null;
  const idx = node.children.findIndex((child) => child.kind === "pane" && child.paneId === paneId);
  if (idx >= 0) {
    const horizontal = node.axis === "horizontal";
    const before = idx > 0 ? firstLeafPaneId(node.children[idx - 1]!) : null;
    if (before) return { anchorPaneId: before, position: horizontal ? "right" : "below" };
    const after = idx + 1 < node.children.length ? firstLeafPaneId(node.children[idx + 1]!) : null;
    return after ? { anchorPaneId: after, position: horizontal ? "left" : "above" } : null;
  }
  for (const child of node.children) {
    const nested = splitPlacementInTree(child, paneId);
    if (nested) return nested;
  }
  return null;
}

export function splitPlacementOf(layout: OnirigiriLayout, paneId: string): SplitPlacement | null {
  const column = findColumn(layout.columns, paneId);
  if (!column || column.cells.length < 2) return null;
  if (column.splitTree) {
    const fromTree = splitPlacementInTree(column.splitTree, paneId);
    if (fromTree) return fromTree;
  }
  const horizontal = column.splitAxis === "horizontal";
  const at = column.cells.findIndex((c) => c.paneId === paneId);
  const before = column.cells[at - 1]?.paneId;
  if (before) return { anchorPaneId: before, position: horizontal ? "right" : "below" };
  const after = column.cells[at + 1]?.paneId;
  return after ? { anchorPaneId: after, position: horizontal ? "left" : "above" } : null;
}

export function placePaneInSplit(
  layout: OnirigiriLayout,
  paneId: string,
  { anchorPaneId, position }: SplitPlacement,
  rowGap = 0,
): OnirigiriLayout {
  const moving = findSingleColumn(layout.columns, paneId);
  const target = layout.columns.find(
    (c) => c !== moving && c.cells.some((cell) => cell.paneId === anchorPaneId),
  );
  if (!moving || !target) return layout;
  const anchor = target.cells.findIndex((c) => c.paneId === anchorPaneId);
  const at = position === "below" || position === "right" ? anchor + 1 : anchor;
  const columns = layout.columns
    .filter((c) => c !== moving)
    .map((c) => {
      const shifted = shiftSlot(c, moving.planeIndex, slot(moving) + 1, -1);
      if (c !== target) return shifted;
      const cells: Cell[] = [...c.cells];
      cells.splice(at, 0, { paneId, reserved: false, weight: cells[anchor]!.weight });
      const prevTree = splitTreeForColumn(c);
      const nextTreeNode = prevTree
        ? insertIntoSplitTree(prevTree, anchorPaneId, paneId, position)
        : null;
      const meta = splitTreeMetadata(nextTreeNode);
      const prevHeight = columnHeight(c.cells, rowGap, isTreeColumn(c));
      const treeSized = Boolean(meta.splitTree) || meta.splitAxis === "horizontal";
      return {
        ...stripSplitMeta(shifted),
        ...meta,
        cells: fillHeight(cells, prevHeight, rowGap, treeSized),
      };
    });
  return withColumns(layout, columns, paneId);
}

function expelPane(
  layout: OnirigiriLayout,
  paneId: string,
  side: "left" | "right",
  rowGap: number,
): OnirigiriLayout {
  const source = findColumn(layout.columns, paneId);
  if (!source || source.cells.length < 2) return layout;
  const cell = source.cells.find((c) => c.paneId === paneId)!;
  const at = side === "left" ? slot(source) : slot(source) + 1;
  const ids = new Set(layout.columns.map((c) => c.columnId));
  const { heightPx: _, ...expelled } = cell;
  const height = columnHeight(source.cells, rowGap, isTreeColumn(source));
  const columns = layout.columns.map((c) => {
    const shifted = shiftSlot(c, source.planeIndex, at, 1);
    return c === source
      ? withCells(
          shifted,
          c.cells.filter((candidate) => candidate !== cell),
          rowGap,
        )
      : shifted;
  });
  columns.push({
    ...stripSplitMeta(source),
    columnId: uniqueColumnId(ids, paneId),
    cells: [
      height === undefined
        ? { ...expelled, weight: 1 }
        : { ...expelled, weight: 1, heightPx: height },
    ],
    slotIndex: at,
  });
  return withColumns(layout, columns, paneId);
}

export function pullPane(
  layout: OnirigiriLayout,
  paneId: string,
  side: "left" | "right",
  rowGap = 0,
  stripGroups?: ReadonlyMap<string, string | null>,
): OnirigiriLayout {
  const source = findColumn(layout.columns, paneId);
  if (!source) return layout;
  if (source.cells.length > 1) {
    const expelled = expelPane(layout, paneId, side, rowGap);
    if (!stripGroups) return expelled;
    const columns = expelled.columns.map((c) => ({ ...c }));
    orderSidebarColumns(columns, new Map([...stripGroups.keys()].map((id, i) => [id, i])));
    return withColumns(expelled, columns, paneId);
  }
  const target = layout.columns.find(
    (c) =>
      c.planeIndex === source.planeIndex && slot(c) === slot(source) + (side === "left" ? -1 : 1),
  );
  if (
    !target ||
    (stripGroups &&
      target.cells.some((c) => c.paneId && stripGroups.get(c.paneId) !== stripGroups.get(paneId)))
  )
    return layout;
  const { heightPx: _, ...joined } = source.cells[0]!;
  const columns = layout.columns
    .filter((c) => c !== source)
    .map((c) => {
      const moved = shiftSlot(c, source.planeIndex, slot(source) + 1, -1);
      if (c !== target) return moved;
      const cells: Cell[] = [...c.cells, { ...joined, weight: 1 }];
      const prevTree = splitTreeForColumn(c);
      const anchorPaneId = c.cells.at(-1)?.paneId;
      const nextTreeNode =
        prevTree && anchorPaneId
          ? insertIntoSplitTree(prevTree, anchorPaneId, paneId, "below")
          : null;
      const meta = splitTreeMetadata(nextTreeNode);
      const prevHeight = columnHeight(c.cells, rowGap, isTreeColumn(c));
      const treeSized = Boolean(meta.splitTree) || meta.splitAxis === "horizontal";
      return {
        ...stripSplitMeta(moved),
        ...meta,
        cells: fillHeight(cells, prevHeight, rowGap, treeSized),
      };
    });
  return withColumns(layout, columns, paneId);
}

const COLUMN_WIDTH_PRESETS = [1 / 3, 1 / 2, 2 / 3, 1] as const;

export function cycleColumnWidth(
  layout: OnirigiriLayout,
  paneId: string,
  { available, minimum, maximum }: { available: number; minimum: number; maximum: number },
): OnirigiriLayout {
  const column = findColumn(layout.columns, paneId);
  if (!column || available <= 0) return layout;
  const current =
    column.widthSpec.unit === "px" ? column.widthSpec.value : column.widthSpec.value * available;
  const widths = [
    ...new Set(
      COLUMN_WIDTH_PRESETS.map((share) =>
        Math.round(Math.min(maximum, Math.max(minimum, share * available))),
      ),
    ),
  ];
  const width = { unit: "px" as const, value: widths.find((w) => w > current + 1) ?? widths[0]! };
  return {
    ...layout,
    columns: layout.columns.map((c) =>
      slot(c) === slot(column)
        ? { ...c, widthSpec: width, idealWidthSpec: width, widthOverride: true }
        : c,
    ),
  };
}

export function replacePane(
  layout: OnirigiriLayout,
  fromPaneId: string,
  toPaneId: string,
  rowGap = 0,
): OnirigiriLayout {
  const target = findColumn(layout.columns, fromPaneId);
  if (!target || fromPaneId === toPaneId) return layout;
  const source = layout.columns.find(
    (c) => c !== target && c.cells.some((cell) => cell.paneId === toPaneId),
  );
  const emptied = source !== undefined && source.cells.length === 1;
  const shift = (c: WorkspaceColumn) =>
    emptied ? shiftSlot(c, source.planeIndex, slot(source) + 1, -1) : c;
  const columns = layout.columns.flatMap((c) => {
    if (c === target) {
      const nextCells = c.cells.flatMap((cell) =>
        cell.paneId === fromPaneId
          ? [{ ...cell, paneId: toPaneId }]
          : cell.paneId === toPaneId
            ? []
            : [cell],
      );
      const liveIds = new Set(
        nextCells.map((cell) => cell.paneId).filter((id): id is string => id !== null),
      );
      const prunedExistingTarget =
        c.splitTree && fromPaneId !== toPaneId
          ? pruneSplitTree(
              c.splitTree,
              new Set(
                c.cells
                  .map((cell) => cell.paneId)
                  .filter((id): id is string => id !== null && id !== toPaneId),
              ),
            )
          : c.splitTree;
      const replacedTree = prunedExistingTarget
        ? replaceInSplitTree(prunedExistingTarget, fromPaneId, toPaneId)
        : null;
      const meta = replacedTree ? splitTreeMetadata(pruneSplitTree(replacedTree, liveIds)) : {};
      return [
        {
          ...(c.splitTree ? { ...stripSplitMeta(shift(c)), ...meta } : shift(c)),
          cells: nextCells,
        },
      ];
    }
    if (c === source)
      return emptied
        ? []
        : [
            withCells(
              c,
              c.cells.filter((cell) => cell.paneId !== toPaneId),
              rowGap,
            ),
          ];
    return [shift(c)];
  });
  const cursorId = cursorPaneId(layout);
  const focusedId = cursorId === null || cursorId === fromPaneId ? toPaneId : cursorId;
  const hasTarget = layout.panes.some((p) => p.paneId === toPaneId);
  const panes = layout.panes.flatMap((p) =>
    p.paneId !== fromPaneId ? [p] : hasTarget ? [] : [{ ...p, paneId: toPaneId }],
  );
  return withColumns({ ...layout, panes }, columns, focusedId);
}

export type DockSide = "above" | "below" | "left" | "right" | "new-column";

export function dockPane(
  layout: OnirigiriLayout,
  paneId: string,
  anchorPaneId: string,
  side: DockSide,
  rowGap = 0,
): OnirigiriLayout {
  if (paneId === anchorPaneId) return layout;
  const movingCol = findColumn(layout.columns, paneId);
  if (!movingCol || !findColumn(layout.columns, anchorPaneId)) return layout;
  const lone = movingCol.cells.length > 1 ? expelPane(layout, paneId, "right", rowGap) : layout;
  if (side !== "new-column")
    return placePaneInSplit(lone, paneId, { anchorPaneId, position: side }, rowGap);
  const anchor = findColumn(lone.columns, anchorPaneId)!;
  const moving = findColumn(lone.columns, paneId)!;
  const before = moving.planeIndex === anchor.planeIndex && slot(moving) < slot(anchor);
  return placePane(lone, paneId, {
    plane: anchor.planeIndex,
    slot: slot(anchor) + (before ? 0 : 1),
    matchPaneId: anchorPaneId,
  });
}

export function fitRows(
  layout: OnirigiriLayout,
  rowHeight: number,
  maxRowHeight: number,
  rowGap: number,
  uniform = false,
): OnirigiriLayout {
  if (
    uniform &&
    layout.columns.every(({ cells }) => cells.length === 1 && cells[0]!.heightPx === undefined)
  )
    return layout;
  const lone = new Map<number, number>();
  const split = new Map<number, number>();
  if (!uniform) {
    for (const column of layout.columns) {
      const treeSized = isTreeColumn(column);
      const heights = column.cells.length === 1 || treeSized ? lone : split;
      heights.set(
        column.planeIndex,
        Math.max(
          heights.get(column.planeIndex) ?? 0,
          columnHeight(column.cells, rowGap, treeSized) ?? rowHeight,
        ),
      );
    }
  }
  let changed = false;
  const columns = layout.columns.map((c) => {
    const treeSized = isTreeColumn(c);
    const height = uniform
      ? rowHeight
      : Math.min(maxRowHeight, lone.get(c.planeIndex) ?? split.get(c.planeIndex)!);
    if (
      (c.cells.length === 1 || treeSized) &&
      c.cells.every((cell) => cell.heightPx === (height === rowHeight ? undefined : height))
    )
      return c;
    const cells =
      c.cells.length === 1 || treeSized
        ? fillHeight(c.cells, height === rowHeight ? undefined : height, rowGap, treeSized)
        : splitHeights(c.cells, height, rowGap);
    if (c.cells.every((cell, i) => cell.heightPx === cells[i]!.heightPx)) return c;
    changed = true;
    return { ...c, cells };
  });
  return changed ? { ...layout, columns } : layout;
}

function splitHeights(cells: readonly Cell[], height: number, rowGap: number): Cell[] {
  const available = Math.max(0, height - rowGap * (cells.length - 1));
  const fixed = cells.reduce((sum, c) => sum + (c.heightPx ?? 0), 0);
  const open = cells.filter((c) => c.heightPx === undefined);
  const weights = open.reduce((sum, c) => sum + (c.weight ?? 1), 0);
  const remainder = available - fixed;
  const share = open.length === 0 ? 0 : remainder > 0 ? remainder : available / cells.length;
  const heights = distributeHeights(
    cells.map((c) => c.heightPx ?? (share * (c.weight ?? 1)) / weights),
    available,
  );
  return cells.map((cell, i) => ({ ...cell, heightPx: heights[i]! }));
}
