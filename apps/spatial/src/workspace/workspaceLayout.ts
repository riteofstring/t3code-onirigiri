import {
  assertOnirigiriLayout,
  type OnirigiriLayout,
  type WorkspaceColumn,
} from "@riteofstring/onirigiri";

import type { ChatTabGroups } from "./chatTabs";
import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

export function isStripMode(mode: string | null): mode is "strip" | "group-strip" {
  return mode === "strip" || mode === "group-strip";
}

export function isGroupGrid(mode: string | null) {
  return mode === "group-rows" || mode === "group-columns";
}

export function usesSidebarGroups(mode: WorkspaceLayoutMode) {
  return isGroupGrid(mode) || mode === "group-strip";
}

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

function columnHeight(cells: readonly Cell[], rowGap: number): number | undefined {
  if (cells.some((cell) => cell.heightPx === undefined)) return undefined;
  return cells.reduce((sum, cell) => sum + cell.heightPx!, 0) + rowGap * (cells.length - 1);
}

function fillHeight(cells: readonly Cell[], height: number | undefined, rowGap: number): Cell[] {
  const open = cells.map(({ heightPx: _heightPx, ...cell }) => cell);
  if (height === undefined) return open;
  const available = Math.max(0, height - rowGap * (cells.length - 1));
  const weights = open.reduce((sum, cell) => sum + (cell.weight ?? 1), 0);
  const heights = open.map((cell) => Math.floor((available * (cell.weight ?? 1)) / weights));
  heights[heights.length - 1]! += available - heights.reduce((sum, value) => sum + value, 0);
  return open.map((cell, index) => ({ ...cell, heightPx: heights[index]! }));
}

function withCells(
  column: WorkspaceColumn,
  cells: readonly Cell[],
  rowGap: number,
): WorkspaceColumn {
  if (cells.length === column.cells.length) return { ...column, cells: [...cells] };
  return { ...column, cells: fillHeight(cells, columnHeight(column.cells, rowGap), rowGap) };
}

function columnOrder(a: WorkspaceColumn, b: WorkspaceColumn) {
  return a.planeIndex - b.planeIndex || slot(a) - slot(b);
}

function transpose(layout: OnirigiriLayout): OnirigiriLayout {
  const columns = layout.columns
    .map((column) => ({
      ...column,
      planeIndex: slot(column),
      slotIndex: column.planeIndex,
    }))
    .sort(columnOrder);
  return {
    ...layout,
    columns: columns.map((column, index) => ({ ...column, index })),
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

function orderProjectRows(fresh: OnirigiriLayout, columns: WorkspaceColumn[]) {
  const rowByPane = new Map(
    fresh.columns.flatMap((column) =>
      column.cells.map((cell) => [cell.paneId, column.planeIndex] as const),
    ),
  );
  const occupied = columnsByRow(columns);
  const savedRows = new Map<number, number | null>();
  const mixed = new Set<number>();
  for (const [index, row] of occupied) {
    let first: number | undefined;
    for (const column of row) {
      for (const cell of column.cells) {
        if (cell.paneId === null) continue;
        const rank = rowByPane.get(cell.paneId)!;
        first ??= rank;
        if (first !== rank) mixed.add(index);
        const previous = savedRows.get(rank);
        savedRows.set(rank, previous === undefined || previous === index ? index : null);
      }
    }
  }
  const rows = [...savedRows].flatMap(([rank, index]) =>
    index === null || mixed.has(index) ? [] : [{ rank, index, row: occupied.get(index)! }],
  );
  const slots = rows.map(({ index }) => index).sort((a, b) => a - b);
  rows.sort((a, b) => a.rank - b.rank);
  rows.forEach(({ row }, i) => {
    for (const column of row) column.planeIndex = slots[i]!;
  });
}

function alignGroupRows(fresh: OnirigiriLayout, current: OnirigiriLayout, rowGap: number) {
  const destinations = new Map(
    fresh.columns.flatMap((column) =>
      column.cells.map((cell) => [cell.paneId, column.planeIndex] as const),
    ),
  );
  const desiredSlots = new Map(
    fresh.columns.flatMap((column) =>
      column.cells.map((cell) => [cell.paneId, slot(column)] as const),
    ),
  );
  const occupied = new Map<number, Set<number>>();
  const aligned: WorkspaceColumn[] = [];
  for (const column of current.columns) {
    const first = column.cells.find(
      (cell) => cell.paneId !== null && destinations.has(cell.paneId),
    );
    if (!first) continue;
    const planeIndex = destinations.get(first.paneId)!;
    const taken = occupied.get(planeIndex) ?? new Set<number>();
    occupied.set(planeIndex, taken);
    let slotIndex = slot(column);
    while (taken.has(slotIndex)) slotIndex++;
    taken.add(slotIndex);
    const cells = column.cells.filter(
      (cell) => cell.paneId === null || destinations.get(cell.paneId) === planeIndex,
    );
    aligned.push({ ...withCells(column, cells, rowGap), planeIndex, slotIndex });
  }
  for (const row of columnsByRow(aligned).values()) {
    const slots = row.map(slot).sort((a, b) => a - b);
    const rank = (column: WorkspaceColumn) =>
      Math.min(...column.cells.map((cell) => desiredSlots.get(cell.paneId) ?? Infinity));
    row.sort((a, b) => rank(a) - rank(b));
    row.forEach((column, i) => {
      column.slotIndex = slots[i]!;
    });
  }
  return aligned;
}

export function restoreChatTabSlots(
  saved: OnirigiriLayout,
  groups: ChatTabGroups,
  fresh: OnirigiriLayout,
): OnirigiriLayout {
  if (!groups.length) return saved;
  const shown = new Set(fresh.panes.map((pane) => pane.paneId));
  const previous = new Set(saved.panes.map((pane) => pane.paneId));
  let layout = saved;
  for (const { hostId, tabs } of groups) {
    const current = tabs.find((tab) => shown.has(tab.id));
    if (!current) continue;
    const from = [hostId, current.id, ...tabs.map((tab) => tab.id)].find((id) => previous.has(id));
    if (from && from !== current.id) layout = replacePane(layout, from, current.id);
  }
  return layout;
}

export function reconcilePaneLayout(
  fresh: OnirigiriLayout,
  current: OnirigiriLayout,
  focusedPaneId?: string | null,
  rowGap = 0,
  mode: WorkspaceLayoutMode = "rows",
): OnirigiriLayout {
  if (mode === "group-columns") {
    return transpose(
      reconcilePaneLayout(
        transpose(fresh),
        transpose(current),
        focusedPaneId,
        rowGap,
        "group-rows",
      ),
    );
  }
  const liveIds = new Set(fresh.panes.map((pane) => pane.paneId));
  const columns = usesSidebarGroups(mode)
    ? alignGroupRows(fresh, current, rowGap)
    : current.columns
        .map((column) =>
          withCells(
            column,
            column.cells.filter((cell) => cell.paneId === null || liveIds.has(cell.paneId)),
            rowGap,
          ),
        )
        .filter((column) => column.cells.length > 0);
  const ownerByPane = new Map(
    columns.flatMap((column) => column.cells.map((cell) => [cell.paneId, column] as const)),
  );
  const columnIds = new Set(columns.map((column) => column.columnId));

  for (const source of fresh.columns) {
    if (source.cells.every((cell) => cell.paneId === null || ownerByPane.has(cell.paneId)))
      continue;
    const neighbors = fresh.columns
      .filter((column) => column.planeIndex === source.planeIndex)
      .toSorted((a, b) => slot(a) - slot(b));
    const at = neighbors.indexOf(source);
    const before = neighbors.slice(0, at).toReversed();
    const after = neighbors.slice(at + 1);
    for (const cell of source.cells) {
      if (cell.paneId === null || ownerByPane.has(cell.paneId)) continue;
      const previous = before
        .flatMap((column) => column.cells.toReversed())
        .map((item) => ownerByPane.get(item.paneId))
        .find(Boolean);
      const next = after
        .flatMap((column) => column.cells)
        .map((item) => ownerByPane.get(item.paneId))
        .find(Boolean);
      const anchor = previous ?? next;
      let planeIndex = anchor?.planeIndex ?? source.planeIndex;
      if (
        mode === "rows" &&
        !anchor &&
        columns.some((column) => column.planeIndex === planeIndex)
      ) {
        planeIndex = Math.max(...columns.map((column) => column.planeIndex)) + 1;
      }
      const slotIndex = anchor ? slot(anchor) + (previous ? 1 : 0) : slot(source);
      for (const column of columns) {
        if (column.planeIndex === planeIndex && slot(column) >= slotIndex) {
          column.slotIndex = slot(column) + 1;
        }
      }
      let columnId = `spatial:${cell.paneId}`;
      for (let suffix = 1; columnIds.has(columnId); suffix += 1)
        columnId = `spatial:${cell.paneId}:${suffix}`;
      columnIds.add(columnId);
      const reference = [anchor, ...columns].find(
        (column) =>
          column?.planeIndex === planeIndex &&
          column.cells.length === 1 &&
          column.cells[0]!.heightPx !== undefined,
      );
      const heightPx = cell.heightPx ?? reference?.cells[0]!.heightPx;
      const added = {
        ...source,
        columnId,
        cells: [heightPx === undefined ? { ...cell } : { ...cell, heightPx }],
        planeIndex,
        slotIndex,
      };
      columns.push(added);
      ownerByPane.set(cell.paneId, added);
    }
  }
  if (mode === "rows") orderProjectRows(fresh, columns);
  const ordered = columns.toSorted(columnOrder);
  const selectedId =
    focusedPaneId ??
    current.columns.find(
      (column) =>
        column.planeIndex === current.cursor.row && slot(column) === current.cursor.column,
    )?.cells[current.cursor.split]?.paneId;
  const owner = selectedId ? ownerByPane.get(selectedId) : undefined;
  return {
    ...fresh,
    columns: ordered.map((column, index) => ({ ...column, index })),
    panes: fresh.panes.map((pane) => ({
      ...pane,
      columnId: ownerByPane.get(pane.paneId)!.columnId,
    })),
    cursor: owner
      ? {
          column: slot(owner),
          row: owner.planeIndex,
          split: owner.cells.findIndex((cell) => cell.paneId === selectedId),
        }
      : current.cursor,
  };
}

export function threadLayoutPositions(layout: OnirigiriLayout) {
  const threadIds = new Set(
    layout.panes.filter((pane) => pane.surfaceKind === "thread").map((pane) => pane.paneId),
  );
  return layout.columns.flatMap((column) =>
    column.cells.flatMap((cell) =>
      cell.paneId !== null && threadIds.has(cell.paneId)
        ? [{ paneId: cell.paneId, plane: column.planeIndex, slot: slot(column) }]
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

export function placePane(
  layout: OnirigiriLayout,
  paneId: string,
  placement: PanePlacement,
  {
    focusPaneId = paneId,
    inserted = true,
  }: { focusPaneId?: string | null; inserted?: boolean } = {},
): OnirigiriLayout {
  const moving = layout.columns.find(
    (column) => column.cells.length === 1 && column.cells[0]!.paneId === paneId,
  );
  if (!moving) return layout;
  const rest = layout.columns
    .filter((column) => column !== moving)
    .map((column) => ({
      ...column,
      slotIndex:
        inserted && column.planeIndex === moving.planeIndex && slot(column) > slot(moving)
          ? slot(column) - 1
          : slot(column),
    }));
  const offset = Math.max(0, -placement.slot);
  const rowOffset = Math.max(0, -placement.plane);
  const target = placement.slot + offset;
  const plane = placement.plane + rowOffset;
  const occupied = rest.some(
    (column) => column.planeIndex === placement.plane && slot(column) + offset === target,
  );
  const shifted = rest.map((column) => {
    const moved = {
      ...column,
      planeIndex: column.planeIndex + rowOffset,
      slotIndex: slot(column) + offset,
    };
    return occupied && moved.planeIndex === plane && moved.slotIndex >= target
      ? { ...moved, slotIndex: moved.slotIndex + 1 }
      : moved;
  });
  const match = layout.columns.find(
    (column) => column.cells.length === 1 && column.cells[0]!.paneId === placement.matchPaneId,
  );
  const heightPx =
    placement.heightPx !== undefined
      ? (placement.heightPx ?? undefined)
      : match
        ? match.cells[0]!.heightPx
        : moving.cells[0]!.heightPx;
  const { heightPx: _previous, ...cell } = moving.cells[0]!;
  const placed = {
    ...moving,
    cells: [heightPx === undefined ? cell : { ...cell, heightPx }],
    planeIndex: plane,
    slotIndex: target,
  };
  const columns = [...shifted, placed]
    .toSorted((a, b) => a.planeIndex - b.planeIndex || slot(a) - slot(b))
    .map((column, index) => ({ ...column, index }));
  const focused =
    focusPaneId === null
      ? undefined
      : columns.find((column) => column.cells.some((cell) => cell.paneId === focusPaneId));
  const column = layout.cursor.column + offset;
  const row = layout.cursor.row + rowOffset;
  return {
    ...layout,
    columns,
    cursor: focused
      ? {
          column: slot(focused),
          row: focused.planeIndex,
          split: focused.cells.findIndex((cell) => cell.paneId === focusPaneId),
        }
      : {
          ...layout.cursor,
          row,
          column: column + (occupied && row === plane && column >= target ? 1 : 0),
        },
  };
}

function cursorOn(columns: readonly WorkspaceColumn[], paneId: string) {
  const column = columns.find((candidate) =>
    candidate.cells.some((cell) => cell.paneId === paneId),
  );
  return column
    ? {
        column: slot(column),
        row: column.planeIndex,
        split: column.cells.findIndex((cell) => cell.paneId === paneId),
      }
    : null;
}

function withColumns(layout: OnirigiriLayout, columns: WorkspaceColumn[], focusPaneId: string) {
  const ordered = columns
    .toSorted((a, b) => a.planeIndex - b.planeIndex || slot(a) - slot(b))
    .map((column, index) => ({ ...column, index }));
  const owner = new Map(
    ordered.flatMap((column) =>
      column.cells.map((cell) => [cell.paneId, column.columnId] as const),
    ),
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

export interface SplitPlacement {
  readonly anchorPaneId: string;
  readonly position: "above" | "below";
}

export function splitPlacementOf(layout: OnirigiriLayout, paneId: string): SplitPlacement | null {
  const column = layout.columns.find((candidate) =>
    candidate.cells.some((cell) => cell.paneId === paneId),
  );
  if (!column || column.cells.length < 2) return null;
  const at = column.cells.findIndex((cell) => cell.paneId === paneId);
  const above = column.cells[at - 1]?.paneId;
  if (above) return { anchorPaneId: above, position: "below" };
  const below = column.cells[at + 1]?.paneId;
  return below ? { anchorPaneId: below, position: "above" } : null;
}

export function placePaneInSplit(
  layout: OnirigiriLayout,
  paneId: string,
  { anchorPaneId, position }: SplitPlacement,
  rowGap = 0,
): OnirigiriLayout {
  const moving = layout.columns.find(
    (column) => column.cells.length === 1 && column.cells[0]!.paneId === paneId,
  );
  const target = layout.columns.find(
    (column) => column !== moving && column.cells.some((cell) => cell.paneId === anchorPaneId),
  );
  if (!moving || !target) return layout;
  const anchor = target.cells.findIndex((cell) => cell.paneId === anchorPaneId);
  const at = position === "below" ? anchor + 1 : anchor;
  const columns = layout.columns
    .filter((column) => column !== moving)
    .map((column) => {
      if (column === target) {
        const cells: Cell[] = [...column.cells];
        cells.splice(at, 0, { paneId, reserved: false, weight: cells[anchor]!.weight });
        return { ...column, cells: fillHeight(cells, columnHeight(column.cells, rowGap), rowGap) };
      }
      return column.planeIndex === moving.planeIndex && slot(column) > slot(moving)
        ? { ...column, slotIndex: slot(column) - 1 }
        : column;
    });
  return withColumns(layout, columns, paneId);
}

function expelPane(
  layout: OnirigiriLayout,
  paneId: string,
  side: "left" | "right",
  rowGap: number,
): OnirigiriLayout {
  const source = layout.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === paneId),
  );
  if (!source || source.cells.length < 2) return layout;
  const cell = source.cells.find((candidate) => candidate.paneId === paneId)!;
  const at = side === "left" ? slot(source) : slot(source) + 1;
  const ids = new Set(layout.columns.map((column) => column.columnId));
  let columnId = `spatial:${paneId}`;
  for (let suffix = 1; ids.has(columnId); suffix += 1) columnId = `spatial:${paneId}:${suffix}`;
  const { heightPx: _heightPx, ...expelled } = cell;
  const height = columnHeight(source.cells, rowGap);
  const columns = layout.columns.map((column) => {
    const shifted =
      column.planeIndex === source.planeIndex && slot(column) >= at
        ? { ...column, slotIndex: slot(column) + 1 }
        : column;
    return column === source
      ? withCells(
          shifted,
          column.cells.filter((candidate) => candidate !== cell),
          rowGap,
        )
      : shifted;
  });
  columns.push({
    ...source,
    columnId,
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
): OnirigiriLayout {
  const source = layout.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === paneId),
  );
  if (!source) return layout;
  if (source.cells.length > 1) return expelPane(layout, paneId, side, rowGap);
  const target = layout.columns.find(
    (column) =>
      column.planeIndex === source.planeIndex &&
      slot(column) === slot(source) + (side === "left" ? -1 : 1),
  );
  if (!target) return layout;
  const { heightPx: _heightPx, ...joined } = source.cells[0]!;
  const columns = layout.columns
    .filter((column) => column !== source)
    .map((column) => {
      const moved =
        column.planeIndex === source.planeIndex && slot(column) > slot(source)
          ? { ...column, slotIndex: slot(column) - 1 }
          : column;
      return column === target
        ? {
            ...moved,
            cells: fillHeight(
              [...column.cells, { ...joined, weight: 1 }],
              columnHeight(column.cells, rowGap),
              rowGap,
            ),
          }
        : moved;
    });
  return withColumns(layout, columns, paneId);
}

export const COLUMN_WIDTH_PRESETS = [1 / 3, 1 / 2, 2 / 3, 1] as const;

export function cycleColumnWidth(
  layout: OnirigiriLayout,
  paneId: string,
  { available, minimum, maximum }: { available: number; minimum: number; maximum: number },
): OnirigiriLayout {
  const column = layout.columns.find((candidate) =>
    candidate.cells.some((cell) => cell.paneId === paneId),
  );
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
  const next = widths.find((width) => width > current + 1) ?? widths[0]!;
  const width = { unit: "px" as const, value: next };
  return {
    ...layout,
    columns: layout.columns.map((candidate) =>
      slot(candidate) === slot(column)
        ? { ...candidate, widthSpec: width, idealWidthSpec: width, widthOverride: true }
        : candidate,
    ),
  };
}

export function replacePane(
  layout: OnirigiriLayout,
  fromPaneId: string,
  toPaneId: string,
  rowGap = 0,
): OnirigiriLayout {
  const target = layout.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === fromPaneId),
  );
  if (!target || fromPaneId === toPaneId) return layout;
  const source = layout.columns.find(
    (column) => column !== target && column.cells.some((cell) => cell.paneId === toPaneId),
  );
  const emptied = source !== undefined && source.cells.length === 1;
  const shift = (column: WorkspaceColumn) =>
    emptied && column.planeIndex === source.planeIndex && slot(column) > slot(source)
      ? { ...column, slotIndex: slot(column) - 1 }
      : column;
  const columns = layout.columns.flatMap((column) => {
    if (column === target)
      return [
        {
          ...shift(column),
          cells: column.cells.flatMap((cell) =>
            cell.paneId === fromPaneId
              ? [{ ...cell, paneId: toPaneId }]
              : cell.paneId === toPaneId
                ? []
                : [cell],
          ),
        },
      ];
    if (column === source)
      return emptied
        ? []
        : [
            withCells(
              column,
              column.cells.filter((cell) => cell.paneId !== toPaneId),
              rowGap,
            ),
          ];
    return [shift(column)];
  });
  const cursorId = cursorPaneId(layout);
  const focusedId = cursorId === null || cursorId === fromPaneId ? toPaneId : cursorId;
  const hasTarget = layout.panes.some((pane) => pane.paneId === toPaneId);
  const panes = layout.panes.flatMap((pane) =>
    pane.paneId !== fromPaneId ? [pane] : hasTarget ? [] : [{ ...pane, paneId: toPaneId }],
  );
  return withColumns({ ...layout, panes }, columns, focusedId);
}

function cursorPaneId(layout: OnirigiriLayout): string | null {
  const column = layout.columns.find(
    (candidate) =>
      candidate.planeIndex === layout.cursor.row && slot(candidate) === layout.cursor.column,
  );
  return column?.cells[layout.cursor.split]?.paneId ?? null;
}

export type DockSide = "above" | "below" | "right";

export function dockPane(
  layout: OnirigiriLayout,
  paneId: string,
  anchorPaneId: string,
  side: DockSide,
  rowGap = 0,
): OnirigiriLayout {
  if (paneId === anchorPaneId) return layout;
  const owner = (id: string) =>
    layout.columns.find((column) => column.cells.some((cell) => cell.paneId === id));
  if (!owner(paneId) || !owner(anchorPaneId)) return layout;
  const lone =
    owner(paneId)!.cells.length > 1 ? expelPane(layout, paneId, "right", rowGap) : layout;
  if (side !== "right")
    return placePaneInSplit(lone, paneId, { anchorPaneId, position: side }, rowGap);
  const anchor = lone.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === anchorPaneId),
  )!;
  const moving = lone.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === paneId),
  )!;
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
): OnirigiriLayout {
  const planeHeights = new Map<number, number>();
  for (const plane of new Set(layout.columns.map((column) => column.planeIndex))) {
    const columns = layout.columns.filter((column) => column.planeIndex === plane);
    const lone = columns.filter((column) => column.cells.length === 1);
    const heights = (lone.length > 0 ? lone : columns).map(
      (column) => columnHeight(column.cells, rowGap) ?? rowHeight,
    );
    planeHeights.set(plane, Math.min(maxRowHeight, Math.max(...heights)));
  }
  let changed = false;
  const columns = layout.columns.map((column) => {
    const height = planeHeights.get(column.planeIndex)!;
    const cells =
      column.cells.length === 1
        ? fillHeight(column.cells, height === rowHeight ? undefined : height, rowGap)
        : splitHeights(column.cells, height, rowGap);
    if (column.cells.every((cell, index) => cell.heightPx === cells[index]!.heightPx))
      return column;
    changed = true;
    return { ...column, cells };
  });
  return changed ? { ...layout, columns } : layout;
}

function splitHeights(cells: readonly Cell[], height: number, rowGap: number): Cell[] {
  const available = Math.max(0, height - rowGap * (cells.length - 1));
  const fixed = cells.reduce((sum, cell) => sum + (cell.heightPx ?? 0), 0);
  const open = cells.filter((cell) => cell.heightPx === undefined);
  const weights = open.reduce((sum, cell) => sum + (cell.weight ?? 1), 0);
  const remainder = available - fixed;
  const share = open.length === 0 ? 0 : remainder > 0 ? remainder : available / cells.length;
  const wanted = cells.map((cell) => cell.heightPx ?? (share * (cell.weight ?? 1)) / weights);
  const total = wanted.reduce((sum, value) => sum + value, 0);
  const heights = wanted.map((value) => Math.floor(total > 0 ? (value * available) / total : 0));
  heights[heights.length - 1]! += available - heights.reduce((sum, value) => sum + value, 0);
  return cells.map((cell, index) => ({ ...cell, heightPx: heights[index]! }));
}
