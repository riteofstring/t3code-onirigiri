import { useSyncExternalStore } from "react";

export type TabDragKind = "chat" | "tool";

export interface TabDragSource {
  readonly kind: TabDragKind;
  readonly tabId: string;
  readonly paneId: string;
  readonly title: string;
  readonly tabCount: number;
}

export type TabDropSide = "above" | "below" | "left" | "right";

export type TabDropTarget =
  | { readonly kind: "into"; readonly paneId: string; readonly index: number }
  | { readonly kind: "side"; readonly paneId: string; readonly side: TabDropSide };

export interface TabDropZone {
  readonly target: TabDropTarget;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly marker: { readonly x: number; readonly y: number; readonly height: number } | null;
  readonly label: string;
}

export interface TabDragState {
  readonly source: TabDragSource;
  readonly x: number;
  readonly y: number;
  readonly zone: TabDropZone | null;
}

export interface TabDragHandlers {
  readonly accepts: (source: TabDragSource, paneId: string) => "tabs" | "split" | null;
  readonly drop: (source: TabDragSource, target: TabDropTarget) => void;
  readonly allowHorizontalSplit?: boolean;
}

const DRAG_THRESHOLD_PX = 6;
const DROP_CHROME_HEIGHT_PX = 48;
const ZONE_INSET_PX = 8;

let state: TabDragState | null = null;
const listeners = new Set<() => void>();

function publish(next: TabDragState | null) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTabDrag(): TabDragState | null {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
}

const SIDE_LABEL: Record<TabDropSide, string> = {
  above: "Above",
  below: "Below",
  left: "Left",
  right: "Right",
};

export const MIN_SPLIT_PANE_WIDTH_PX = 320;
export const MIN_SPLIT_PANE_HEIGHT_PX = 340;
const SPLIT_GAP_PX = 12;

export function splitAvailability(box: { readonly width: number; readonly height: number }): {
  readonly horizontal: boolean;
  readonly vertical: boolean;
} {
  return {
    horizontal: box.width <= 0 || box.width >= MIN_SPLIT_PANE_WIDTH_PX * 2 + SPLIT_GAP_PX,
    vertical: box.height <= 0 || box.height >= MIN_SPLIT_PANE_HEIGHT_PX * 2 + SPLIT_GAP_PX,
  };
}

export function resolveDropSide(
  box: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
  x: number,
  y: number,
  chromeHeightPx: number,
  allowHorizontalSplit: boolean,
  allowVerticalSplit = true,
): TabDropSide | null {
  const canHorizontal = allowHorizontalSplit && box.width > 0;
  if (!canHorizontal && !allowVerticalSplit) return null;
  const bodyTop = box.top + chromeHeightPx;
  const bodyHeight = Math.max(1, box.top + box.height - bodyTop);
  const ny = Math.min(1, Math.max(0, (y - bodyTop) / bodyHeight));
  if (!canHorizontal) return ny < 0.5 ? "above" : "below";
  const nx = Math.min(1, Math.max(0, (x - box.left) / box.width));
  if (!allowVerticalSplit) return nx < 0.5 ? "left" : "right";
  const distLeft = nx;
  const distRight = 1 - nx;
  const distTop = ny;
  const distBottom = 1 - ny;
  const minDist = Math.min(distTop, distBottom, distLeft, distRight);
  if (minDist === distTop) return "above";
  if (minDist === distBottom) return "below";
  return minDist === distLeft ? "left" : "right";
}

function paneElementAt(x: number, y: number): HTMLElement | null {
  for (const element of document.elementsFromPoint(x, y)) {
    if (!(element instanceof HTMLElement)) continue;
    if (element.closest("[data-spatial-tab-drag-overlay]")) continue;
    const pane = element.closest<HTMLElement>("[data-onirigiri-pane-id]");
    if (pane) return pane;
  }
  return null;
}

function insertionIndex(pane: HTMLElement, source: TabDragSource, x: number) {
  const tabs = [...pane.querySelectorAll<HTMLElement>("[data-spatial-tab-id]")].filter(
    (tab) => tab.dataset.spatialTabId !== source.tabId,
  );
  const index = tabs.findIndex((tab) => {
    const box = tab.getBoundingClientRect();
    return x < box.left + box.width / 2;
  });
  const at = tabs.length === 0 ? 1 : index === -1 ? tabs.length : index;
  const strip = pane.querySelector<HTMLElement>("[data-spatial-pane-tabs]");
  const before = tabs[at];
  const after = tabs[at - 1];
  const anchor = before ?? after;
  const box = anchor?.getBoundingClientRect() ?? strip?.getBoundingClientRect() ?? null;
  const marker = box
    ? { x: before ? box.left - 2 : box.right + 2, y: box.top, height: box.height }
    : null;
  return { index: at, marker };
}

function resolveTabDropZone(
  source: TabDragSource,
  x: number,
  y: number,
  handlers: TabDragHandlers,
): TabDropZone | null {
  const pane = paneElementAt(x, y);
  const paneId = pane?.dataset.onirigiriPaneId;
  if (!pane || !paneId) return null;
  const accepted = handlers.accepts(source, paneId);
  if (!accepted) return null;
  const box = pane.getBoundingClientRect();
  if (accepted === "tabs" && y - box.top <= DROP_CHROME_HEIGHT_PX) {
    if (paneId === source.paneId && source.tabCount < 2) return null;
    const { index, marker } = insertionIndex(pane, source, x);
    return {
      target: { kind: "into", paneId, index },
      rect: { x: box.left, y: box.top, width: box.width, height: DROP_CHROME_HEIGHT_PX },
      marker,
      label: paneId === source.paneId ? "Move here" : "Add as tab",
    };
  }
  if (paneId === source.paneId && source.tabCount < 2) return null;
  const room = splitAvailability(box);
  const side = resolveDropSide(
    box,
    x,
    y,
    accepted === "tabs" ? DROP_CHROME_HEIGHT_PX : 0,
    handlers.allowHorizontalSplit !== false && room.horizontal,
    room.vertical,
  );
  if (!side) return null;
  const half = {
    above: { x: box.left, y: box.top, width: box.width, height: box.height / 2 },
    below: { x: box.left, y: box.top + box.height / 2, width: box.width, height: box.height / 2 },
    left: { x: box.left, y: box.top, width: box.width / 2, height: box.height },
    right: { x: box.left + box.width / 2, y: box.top, width: box.width / 2, height: box.height },
  }[side];
  return {
    target: { kind: "side", paneId, side },
    rect: {
      x: half.x + ZONE_INSET_PX,
      y: half.y + ZONE_INSET_PX,
      width: Math.max(0, half.width - ZONE_INSET_PX * 2),
      height: Math.max(0, half.height - ZONE_INSET_PX * 2),
    },
    marker: null,
    label: SIDE_LABEL[side],
  };
}

export function beginTabDrag(
  event:
    | PointerEvent
    | {
        button: number;
        pointerType: string;
        clientX: number;
        clientY: number;
        altKey: boolean;
        ctrlKey: boolean;
        metaKey: boolean;
        shiftKey: boolean;
      },
  source: TabDragSource,
  handlers: TabDragHandlers,
): boolean {
  if (event.button !== 0 || event.pointerType === "touch") return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (state) return false;
  const startX = event.clientX;
  const startY = event.clientY;
  let dragging = false;
  const finish = (commit: boolean) => {
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", onCancel);
    const zone = state?.zone ?? null;
    if (dragging) {
      const swallow = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    }
    publish(null);
    if (commit && zone) handlers.drop(source, zone.target);
  };
  const onMove = (move: PointerEvent) => {
    if (!dragging) {
      if (Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_THRESHOLD_PX) return;
      dragging = true;
      window.getSelection()?.removeAllRanges();
    }
    move.preventDefault();
    publish({
      source,
      x: move.clientX,
      y: move.clientY,
      zone: resolveTabDropZone(source, move.clientX, move.clientY, handlers),
    });
  };
  const onUp = () => finish(dragging);
  const onCancel = () => finish(false);
  const onKey = (key: KeyboardEvent) => {
    if (key.key !== "Escape" || !dragging) return;
    key.preventDefault();
    key.stopPropagation();
    finish(false);
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", onCancel);
  return true;
}
