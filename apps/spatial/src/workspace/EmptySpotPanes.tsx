import type { OnirigiriLayout } from "@riteofstring/onirigiri";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import type { WorkspaceLayoutMode } from "./useWorkspacePanes";
import { isStripMode, type PanePlacement } from "./workspaceLayout";
import { parseTransform2D } from "./worldPaneGeometry";

const DRAG_TOLERANCE_PX = 4;
const DEFAULT_GAP_PX = 8;
const MEASURE_SETTLE_MS = 150;
const RESIZE_FADE_FALLBACK_MS = 1500;

export interface EmptySpot {
  readonly key: string;
  readonly ownerPaneId: string | null;
  readonly placement: PanePlacement;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface Placed {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly plane: number;
  readonly slot: number;
  readonly draft: boolean;
}

interface Band {
  readonly start: number;
  readonly size: number;
}

function median(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function bands(
  known: Map<number, Band>,
  from: number,
  to: number,
  gap: number,
  size = median(
    [...known.values()].map((band) => band.size),
    0,
  ),
): Map<number, Band> {
  const indexes = [...known.keys()].toSorted((a, b) => a - b);
  const result = new Map(known);
  if (Math.min(size, size + gap) <= 0) return result;
  for (let index = indexes[0]! - 1; ; index -= 1) {
    const next = result.get(index + 1)!;
    const band = { start: next.start - gap - size, size };
    if (band.start + band.size < from) break;
    result.set(index, band);
  }
  for (let index = indexes[0]! + 1; ; index += 1) {
    if (result.has(index)) continue;
    const previous = result.get(index - 1)!;
    const band = { start: previous.start + previous.size + gap, size };
    if (band.start > to && index > indexes.at(-1)!) break;
    result.set(index, band);
  }
  return result;
}

function nearest(panes: readonly Placed[], slot: number): Placed | undefined {
  return panes.toSorted((a, b) => Math.abs(a.slot - slot) - Math.abs(b.slot - slot))[0];
}

const empty: readonly EmptySpot[] = [];

function measureGrid(
  stage: HTMLElement,
  world: HTMLElement,
  layout: OnirigiriLayout | null,
  focusedPaneId: string | null,
  defaultRowHeight: number | null,
  mode: WorkspaceLayoutMode,
): readonly EmptySpot[] {
  const viewElement = stage.querySelector<HTMLElement>('[data-onirigiri-slot="stage"]');
  if (!viewElement || !layout || world.offsetWidth === 0) return empty;
  const origin = world.getBoundingClientRect();
  const scale = origin.width / world.offsetWidth || 1;
  if (scale < 0.99 && stage.querySelector('[data-onirigiri-surface-kind="empty-frame"]')) {
    const rounded = scale.toFixed(3);
    if (stage.style.getPropertyValue("--spatial-overview-scale") !== rounded) {
      stage.style.setProperty("--spatial-overview-scale", rounded);
    }
  }
  const toWorld = (x: number, y: number) => ({
    x: (x - origin.left) / scale,
    y: (y - origin.top) / scale,
  });
  const screen = viewElement.getBoundingClientRect();
  const overscan = scale < 0.99 ? 0.75 : 1;
  const topLeft = toWorld(
    screen.left - screen.width * overscan,
    screen.top - screen.height * overscan,
  );
  const bottomRight = toWorld(
    screen.right + screen.width * overscan,
    screen.bottom + screen.height * overscan,
  );
  const located = new Map(
    layout.columns.flatMap((column) =>
      column.cells.flatMap((cell) =>
        cell.paneId === null
          ? []
          : [
              [
                cell.paneId,
                { plane: column.planeIndex, slot: column.slotIndex ?? column.index },
              ] as const,
            ],
      ),
    ),
  );
  const placed: Placed[] = [];
  for (const element of stage.querySelectorAll<HTMLElement>('[data-onirigiri-slot="pane"]')) {
    const id = element.dataset.onirigiriPaneId;
    const place = id ? located.get(id) : undefined;
    if (!id || !place) continue;
    const parsed = parseTransform2D(element.style.transform);
    const pw = parsed ? Number.parseFloat(element.style.width) : Number.NaN;
    const ph = parsed ? Number.parseFloat(element.style.height) : Number.NaN;
    const hasFast = parsed !== null && Number.isFinite(pw) && Number.isFinite(ph) && pw > 0 && ph > 0;
    const box = hasFast ? null : element.getBoundingClientRect();
    const start = box ? toWorld(box.left, box.top) : null;
    placed.push({
      id,
      left: hasFast ? parsed.x : start!.x,
      top: hasFast ? parsed.y : start!.y,
      width: hasFast ? pw * parsed.scale : box!.width / scale,
      height: hasFast ? ph * parsed.scale : box!.height / scale,
      draft: element.dataset.onirigiriSurfaceKind === "draft",
      ...place,
    });
  }
  if (placed.length === 0) return empty;
  const slots = new Map<number, Band>();
  const planes = new Map<number, Placed[]>();
  for (const pane of placed) {
    if (!slots.has(pane.slot)) slots.set(pane.slot, { start: pane.left, size: pane.width });
    planes.set(pane.plane, [...(planes.get(pane.plane) ?? []), pane]);
  }
  const slotGap = median(
    [...slots].flatMap(([slot, band]) => {
      const next = slots.get(slot + 1);
      return next ? [next.start - band.start - band.size] : [];
    }),
    DEFAULT_GAP_PX,
  );
  const top = (plane: number) => Math.min(...planes.get(plane)!.map((pane) => pane.top));
  const bottom = (plane: number) =>
    Math.max(...planes.get(plane)!.map((pane) => pane.top + pane.height));
  const rowGap = median(
    [...planes.keys()].flatMap((plane) =>
      planes.has(plane + 1) ? [top(plane + 1) - bottom(plane)] : [],
    ),
    slotGap,
  );
  const columns = bands(slots, topLeft.x, bottomRight.x, slotGap);
  const emptyHeight =
    defaultRowHeight ??
    median(
      placed.map((pane) => pane.height),
      0,
    );
  const rows = bands(
    new Map(
      [...planes.keys()].map((plane) => [
        plane,
        { start: top(plane), size: bottom(plane) - top(plane) },
      ]),
    ),
    topLeft.y,
    bottomRight.y,
    rowGap,
    emptyHeight,
  );
  const occupied = new Set(placed.map(({ plane, slot }) => `${plane}|${slot}`));
  const cells: EmptySpot[] = [];
  for (const [plane, row] of rows) {
    const panes = planes.get(plane);
    if (!panes && isStripMode(mode)) continue;
    for (const [slot, column] of columns) {
      if (column.start + column.size < topLeft.x || column.start > bottomRight.x) continue;
      if (occupied.has(`${plane}|${slot}`)) continue;
      const match = panes ? nearest(panes, slot) : undefined;
      const height = panes ? row.size : emptyHeight;
      if (row.start + height < topLeft.y || row.start > bottomRight.y || height <= 0) continue;
      const owner = panes
        ? (nearest(
            panes.filter((pane) => !pane.draft),
            slot,
          )?.id ?? null)
        : focusedPaneId;
      cells.push({
        key: `${plane}|${slot}`,
        ownerPaneId: owner,
        placement: panes
          ? { plane, slot, matchPaneId: match?.id ?? null }
          : { plane, slot, heightPx: null },
        left: column.start,
        top: row.start,
        width: column.size,
        height,
      });
    }
  }
  return cells;
}

export const EmptySpotGrid = memo(function EmptySpotGrid({
  stage,
  enabled,
  subscribeMotion,
  isCameraMoving,
  getLayout,
  getFocusedPaneId,
  defaultRowHeight,
  revision,
  mode,
  showGrid,
  cellsRef,
  onAdd,
}: {
  stage: HTMLElement | null;
  enabled: boolean;
  subscribeMotion: ((listener: () => void) => () => void) | undefined;
  isCameraMoving: (() => boolean) | undefined;
  getLayout: () => OnirigiriLayout | null;
  getFocusedPaneId: () => string | null;
  defaultRowHeight: number | null;
  revision: unknown;
  mode: WorkspaceLayoutMode;
  showGrid: boolean;
  cellsRef: RefObject<readonly EmptySpot[]>;
  onAdd: (spot: EmptySpot) => void;
}) {
  const [grid, setGrid] = useState(empty);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const latest = useRef({ getLayout, getFocusedPaneId, isCameraMoving });
  // oxlint-disable-next-line react/refs -- The settle timer reads the latest layout getters without restarting when they change.
  latest.current = { getLayout, getFocusedPaneId, isCameraMoving };
  const cells = enabled ? grid : empty;
  // oxlint-disable-next-line react/refs -- Keeps the Enter-key handler in sync without re-rendering the workspace.
  cellsRef.current = cells;
  useEffect(() => {
    if (!stage || !enabled) {
      // oxlint-disable-next-line react/set-state-in-effect -- Drops the layer when the stage is gone or empty spots are turned off.
      setContainer(null);
      return;
    }
    const layer = stage.ownerDocument.createElement("div");
    layer.className = "spatial-empty-cells";
    const attach = () => {
      const world = stage.querySelector<HTMLElement>("[data-onirigiri-world-surface]");
      if (!world) return;
      observer.disconnect();
      world.prepend(layer);
      setContainer(layer);
    };
    const observer = new MutationObserver(attach);
    observer.observe(stage, { childList: true, subtree: true });
    attach();
    return () => {
      observer.disconnect();
      layer.remove();
      setContainer(null);
    };
  }, [enabled, stage]);
  useEffect(() => {
    if (!stage || !container) return;
    let observed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => delete container.dataset.resizing;
    const resize = new ResizeObserver(() => {
      if (!observed) {
        observed = true;
        return;
      }
      if (!container.dataset.resizing) container.dataset.resizing = "true";
      clearTimeout(timer);
      timer = setTimeout(settle, RESIZE_FADE_FALLBACK_MS);
    });
    resize.observe(stage);
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      settle();
    };
  }, [container, stage]);
  useEffect(() => {
    const world = stage?.querySelector<HTMLElement>("[data-onirigiri-world-surface]");
    if (!stage || !world || !enabled) {
      // oxlint-disable-next-line react/set-state-in-effect -- Clears the measured cells when there is no world surface to measure.
      setGrid(empty);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let covered: { left: number; top: number; right: number; bottom: number; scale: number } | null =
      null;
    const measure = () => {
      if (latest.current.isCameraMoving?.()) return;
      if (container) delete container.dataset.resizing;
      const viewElement = stage.querySelector<HTMLElement>('[data-onirigiri-slot="stage"]');
      if (viewElement && world.offsetWidth > 0) {
        const origin = world.getBoundingClientRect();
        const scale = origin.width / world.offsetWidth || 1;
        const screen = viewElement.getBoundingClientRect();
        const viewLeft = (screen.left - origin.left) / scale;
        const viewTop = (screen.top - origin.top) / scale;
        const viewRight = (screen.right - origin.left) / scale;
        const viewBottom = (screen.bottom - origin.top) / scale;
        if (
          covered &&
          Math.abs(covered.scale - scale) < 0.005 &&
          viewLeft >= covered.left &&
          viewTop >= covered.top &&
          viewRight <= covered.right &&
          viewBottom <= covered.bottom
        )
          return;
        const overscan = scale < 0.99 ? 0.75 : 1;
        covered = {
          left: (screen.left - screen.width * overscan - origin.left) / scale,
          top: (screen.top - screen.height * overscan - origin.top) / scale,
          right: (screen.right + screen.width * overscan - origin.left) / scale,
          bottom: (screen.bottom + screen.height * overscan - origin.top) / scale,
          scale,
        };
      } else {
        covered = null;
      }
      setGrid(
        measureGrid(
          stage,
          world,
          latest.current.getLayout(),
          latest.current.getFocusedPaneId(),
          defaultRowHeight,
          mode,
        ),
      );
    };
    const schedule = () => {
      clearTimeout(timer);
      if (!latest.current.isCameraMoving?.()) timer = setTimeout(measure, MEASURE_SETTLE_MS);
    };
    schedule();
    const stopMotion = subscribeMotion?.(schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    return () => {
      clearTimeout(timer);
      stopMotion?.();
      resize.disconnect();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A new layout revision measures the empty cells again.
  }, [container, defaultRowHeight, enabled, mode, revision, stage, subscribeMotion]);
  if (!container) return null;
  const centre = (event: ReactPointerEvent<HTMLDivElement>) => {
    const cell = event.currentTarget;
    const box = cell.getBoundingClientRect();
    const view = cell.closest('[data-onirigiri-slot="stage"]')?.getBoundingClientRect() ?? box;
    const scale = box.width / cell.offsetWidth || 1;
    const x = (Math.max(box.left, view.left) + Math.min(box.right, view.right)) / 2;
    const y = (Math.max(box.top, view.top) + Math.min(box.bottom, view.bottom)) / 2;
    cell.style.setProperty("--spot-x", `${(x - box.left) / scale}px`);
    cell.style.setProperty("--spot-y", `${(y - box.top) / scale}px`);
    cell.style.setProperty("--spot-scale", String(1 / scale));
  };
  return createPortal(
    cells.map((cell) => (
      <div
        key={cell.key}
        aria-hidden="true"
        className="spatial-empty-cell"
        data-show-grid={String(showGrid)}
        style={{
          transform: `translate(${cell.left}px, ${cell.top}px)`,
          width: cell.width,
          height: cell.height,
        }}
        onPointerEnter={(event) => {
          setHoveredKey(cell.key);
          centre(event);
        }}
        onPointerLeave={() => {
          setHoveredKey((current) => (current === cell.key ? null : current));
        }}
      >
        {hoveredKey === cell.key ? (
          <button
            type="button"
            tabIndex={-1}
            className="spatial-empty-cell__label"
            onPointerDown={(event) => {
              press.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
            }}
            onClick={(event) => {
              const start = press.current;
              press.current = null;
              if (
                !start ||
                event.button !== 0 ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.shiftKey ||
                Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_TOLERANCE_PX
              )
                return;
              onAdd(cell);
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <path d="M8 3.5v9M3.5 8h9" />
            </svg>
            New pane
          </button>
        ) : null}
      </div>
    )),
    container,
  );
});
