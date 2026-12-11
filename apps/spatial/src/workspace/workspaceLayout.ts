import {
  assertOnirigiriLayout,
  type OnirigiriLayout,
  type WorkspaceColumn,
} from "@riteofstring/onirigiri";

import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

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

function withCells(column: WorkspaceColumn, cells: WorkspaceColumn["cells"]): WorkspaceColumn {
  if (cells.length !== 1 || column.cells.length < 2) return { ...column, cells };
  const { heightPx: _heightPx, ...cell } = cells[0]!;
  return { ...column, cells: [cell] };
}

export function reconcilePaneLayout(
  fresh: OnirigiriLayout,
  current: OnirigiriLayout,
  focusedPaneId?: string | null,
): OnirigiriLayout {
  const liveIds = new Set(fresh.panes.map((pane) => pane.paneId));
  const columns = current.columns
    .map((column) =>
      withCells(
        column,
        column.cells.filter((cell) => cell.paneId === null || liveIds.has(cell.paneId)),
      ),
    )
    .filter((column) => column.cells.length > 0);
  const ownerByPane = new Map(
    columns.flatMap((column) => column.cells.map((cell) => [cell.paneId, column] as const)),
  );
  const columnIds = new Set(columns.map((column) => column.columnId));

  for (const source of fresh.columns) {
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
      if (!anchor && columns.some((column) => column.planeIndex === planeIndex)) {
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
  const ordered = columns.toSorted((a, b) => a.planeIndex - b.planeIndex || slot(a) - slot(b));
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
        const cells = column.cells.map(({ heightPx: _heightPx, ...cell }) => cell);
        cells.splice(at, 0, { paneId, reserved: false, weight: cells[anchor]!.weight });
        return { ...column, cells };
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
  const columns = layout.columns.map((column) => {
    const shifted =
      column.planeIndex === source.planeIndex && slot(column) >= at
        ? { ...column, slotIndex: slot(column) + 1 }
        : column;
    return column === source
      ? { ...shifted, cells: column.cells.filter((candidate) => candidate !== cell) }
      : shifted;
  });
  columns.push({
    ...source,
    columnId,
    cells: [{ ...expelled, weight: 1 }],
    slotIndex: at,
  });
  return withColumns(layout, columns, paneId);
}

export function pullPane(
  layout: OnirigiriLayout,
  paneId: string,
  side: "left" | "right",
): OnirigiriLayout {
  const source = layout.columns.find((column) =>
    column.cells.some((cell) => cell.paneId === paneId),
  );
  if (!source) return layout;
  if (source.cells.length > 1) return expelPane(layout, paneId, side);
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
            cells: [
              ...column.cells.map(({ heightPx: _cellHeight, ...cell }) => cell),
              { ...joined, weight: 1 },
            ],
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
        : [withCells(column, column.cells.filter((cell) => cell.paneId !== toPaneId))];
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

export type DockSide = "left" | "right" | "above" | "below";

export function dockPane(
  layout: OnirigiriLayout,
  paneId: string,
  anchorPaneId: string,
  side: DockSide,
): OnirigiriLayout {
  if (paneId === anchorPaneId) return layout;
  const owner = (current: OnirigiriLayout, id: string) =>
    current.columns.find((column) => column.cells.some((cell) => cell.paneId === id));
  if (!owner(layout, paneId) || !owner(layout, anchorPaneId)) return layout;
  const lone =
    owner(layout, paneId)!.cells.length > 1 ? expelPane(layout, paneId, "right") : layout;
  if (side === "above" || side === "below")
    return placePaneInSplit(lone, paneId, { anchorPaneId, position: side });
  const moving = owner(lone, paneId)!;
  const anchor = owner(lone, anchorPaneId)!;
  const anchorSlot =
    slot(anchor) - (moving.planeIndex === anchor.planeIndex && slot(moving) < slot(anchor) ? 1 : 0);
  return placePane(
    lone,
    paneId,
    {
      plane: anchor.planeIndex,
      slot: side === "left" ? anchorSlot : anchorSlot + 1,
      heightPx: null,
    },
    { focusPaneId: paneId, inserted: true },
  );
}

export function divideSplitColumns(
  layout: OnirigiriLayout,
  rowHeight: number,
  rowGap: number,
): OnirigiriLayout {
  let divided = false;
  const columns = layout.columns.map((column) => {
    if (column.cells.length < 2) return column;
    const available = Math.max(0, rowHeight - rowGap * (column.cells.length - 1));
    const fixed = column.cells.reduce((sum, cell) => sum + (cell.heightPx ?? 0), 0);
    const open = column.cells.filter((cell) => cell.heightPx === undefined);
    const weights = open.reduce((sum, cell) => sum + (cell.weight ?? 1), 0);
    const remainder = available - fixed;
    const share =
      open.length === 0 ? 0 : remainder > 0 ? remainder : available / column.cells.length;
    const wanted = column.cells.map(
      (cell) => cell.heightPx ?? (share * (cell.weight ?? 1)) / weights,
    );
    const total = wanted.reduce((sum, height) => sum + height, 0);
    const scale = total > available ? available / total : 1;
    const heights = wanted.map((height) => Math.floor(height * scale));
    if (column.cells.every((cell, index) => cell.heightPx === heights[index])) return column;
    divided = true;
    return {
      ...column,
      cells: column.cells.map((cell, index) => ({ ...cell, heightPx: heights[index]! })),
    };
  });
  return divided ? { ...layout, columns } : layout;
}
