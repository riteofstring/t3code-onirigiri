import {
  createWorkspaceScene,
  serializeWorkspaceLayout,
  type OnirigiriLayout,
  type OnirigiriWorkspaceHandle,
  type WorkspaceGridAxes,
} from "@riteofstring/onirigiri";
import { useEffect, useMemo, useRef, type RefObject } from "react";

import { joinChat, type ChatTabChange, type ChatTabGroups } from "./chatTabs";
import type { createPaneLifecycleStore } from "./paneLifecycle";
import type { PendingDraftOp } from "./useDraftCreation";
import { toolPaneSurface, type ToolPane } from "./useToolPanes";
import {
  threadPaneId,
  type WorkspaceDraft,
  type WorkspaceLayoutMode,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";
import {
  dockPane,
  isGroupGrid,
  placePane,
  placePaneInSplit,
  reconcilePaneLayout,
  replacePane,
  rippleRemovedSlots,
  splitPlacementOf,
  usesSidebarGroups,
  type DockSide,
  type PanePlacement,
  type RemovedColumnSlot,
  type SplitPlacement,
} from "./workspaceLayout";

function stripGroups(mode: string, panes: readonly WorkspacePaneDefinition[]) {
  return mode === "group-strip"
    ? new Map(panes.map((pane) => [pane.paneId, pane.laneGroup?.id ?? null]))
    : undefined;
}

const PENDING_INTENT_TTL_MS = 15_000;

interface ExpiringIntent<T> {
  readonly value: T;
  readonly expiresAt: number;
}

function pruneExpired<T>(map: Map<string, ExpiringIntent<T>>, now: number) {
  for (const [key, entry] of map) {
    if (now >= entry.expiresAt) map.delete(key);
  }
}

export interface PendingDockOp {
  anchorPaneId: string;
  side: DockSide;
  destination?: string | null | undefined;
  expiresAt?: number;
}

export interface ReconciliationQueue {
  readonly enqueueFocus: (paneId: string) => void;
  readonly enqueuePlacement: (paneId: string, placement: PanePlacement) => void;
  readonly enqueueSplit: (paneId: string, split: SplitPlacement) => void;
  readonly enqueueDock: (paneId: string, dock: PendingDockOp) => void;
  readonly cancelDock: (paneId: string, expected: PendingDockOp) => void;
  readonly enqueueNewTabHost: (paneId: string, hostPaneId: string) => void;
  readonly consumeNewTabHost: (paneId: string) => boolean;
  readonly recordRippleSlot: (paneId: string, slot: RemovedColumnSlot) => void;
}

export interface UsePaneReconciliationOptions {
  workspaceId: string;
  gridAxes: WorkspaceGridAxes;
  layoutMode: WorkspaceLayoutMode;
  terminalBelow: boolean;
  workspacePaneDefaults: NonNullable<
    NonNullable<Parameters<typeof createWorkspaceScene>[0]>["paneDefaults"]
  >;
  initialPanes: readonly WorkspacePaneDefinition[] | null;
  panes: readonly WorkspacePaneDefinition[] | null;
  panesRef: RefObject<readonly WorkspacePaneDefinition[] | null>;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  requestedRoutesRef: RefObject<Set<string>>;
  pendingDraftOpsRef: RefObject<Map<string, PendingDraftOp>>;
  lifecycle: ReturnType<typeof createPaneLifecycleStore> | null;
  applyChatTabs: (update: (groups: ChatTabGroups) => ChatTabChange) => ChatTabChange;
  takeChatSwaps: () => ReadonlyArray<{ from: string; to: string }>;
  removeToolPane: (paneId: string) => void;
  rowGap: () => number;
  fitSplits: (layout: OnirigiriLayout) => OnirigiriLayout;
}

export function usePaneReconciliation({
  workspaceId,
  gridAxes,
  layoutMode,
  terminalBelow,
  workspacePaneDefaults,
  initialPanes,
  panes,
  panesRef,
  workspaceRef,
  requestedRoutesRef,
  pendingDraftOpsRef,
  lifecycle,
  applyChatTabs,
  takeChatSwaps,
  removeToolPane,
  rowGap,
  fitSplits,
}: UsePaneReconciliationOptions) {
  const pendingFocusPaneIdRef = useRef<string | null>(null);
  const pendingNewTabHostRef = useRef(new Map<string, ExpiringIntent<string>>());
  const pendingRippleColumnsRef = useRef(new Map<string, ExpiringIntent<RemovedColumnSlot>>());
  const pendingPlacementRef = useRef(new Map<string, ExpiringIntent<PanePlacement>>());
  const pendingSplitRef = useRef(new Map<string, ExpiringIntent<SplitPlacement>>());
  const pendingDockRef = useRef(new Map<string, PendingDockOp>());

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!panes || !workspace) return;
    const now = Date.now();
    pruneExpired(pendingNewTabHostRef.current, now);
    pruneExpired(pendingRippleColumnsRef.current, now);
    pruneExpired(pendingPlacementRef.current, now);
    pruneExpired(pendingSplitRef.current, now);
    const previous = panesRef.current ?? initialPanes;
    if (!previous || previous === panes) {
      panesRef.current = panes;
      return;
    }
    const previousById = new Map(previous.map((pane) => [pane.paneId, pane]));
    if (pendingNewTabHostRef.current.size > 0) {
      const matchedTab = panes.find(
        (pane) =>
          pane.surfaceKind === "draft" &&
          !previousById.has(pane.paneId) &&
          pendingNewTabHostRef.current.has(pane.paneId),
      );
      if (matchedTab) {
        const tabHost = pendingNewTabHostRef.current.get(matchedTab.paneId)!.value;
        pendingNewTabHostRef.current.delete(matchedTab.paneId);
        pendingFocusPaneIdRef.current = matchedTab.paneId;
        applyChatTabs((groups) => joinChat(groups, tabHost, matchedTab.paneId));
        return;
      }
    }
    panesRef.current = panes;
    const grouped = usesSidebarGroups(layoutMode);
    if (
      panes.length !== previous.length ||
      panes.some((pane) => {
        const before = previousById.get(pane.paneId);
        return (
          !before ||
          before.planeIndex !== pane.planeIndex ||
          (grouped &&
            (before.laneGroup?.id !== pane.laneGroup?.id ||
              (layoutMode === "group-strip" && before.slotIndex !== pane.slotIndex)))
        );
      })
    ) {
      const { scene } = createWorkspaceScene({
        gridAxes,
        id: workspaceId,
        paneDefaults: workspacePaneDefaults,
        panes,
      });
      const selectedId = workspace.getSnapshot().focusedPaneId;
      let current = workspace.getLayout();
      let animateRearrangement =
        grouped &&
        panes.length === previous.length &&
        panes.some((pane) => {
          const before = previousById.get(pane.paneId);
          return before !== undefined && before.laneGroup?.id !== pane.laneGroup?.id;
        });
      if (pendingRippleColumnsRef.current.size > 0) {
        const livePaneIds = new Set(panes.map((pane) => pane.paneId));
        const removedSlots: RemovedColumnSlot[] = [];
        for (const [paneId, entry] of pendingRippleColumnsRef.current) {
          if (livePaneIds.has(paneId)) continue;
          pendingRippleColumnsRef.current.delete(paneId);
          removedSlots.push(entry.value);
        }
        if (removedSlots.length > 0) {
          current = rippleRemovedSlots(current, removedSlots, layoutMode);
          animateRearrangement = true;
        }
      }
      const newDrafts = panes.filter(
        (pane) => pane.surfaceKind === "draft" && !previousById.has(pane.paneId),
      );
      if (newDrafts.length > 0 && pendingDraftOpsRef.current.size > 0) {
        let handledAll = true;
        let focusAfterOp: string | null = null;
        for (const newDraft of newDrafts) {
          const op = pendingDraftOpsRef.current.get(newDraft.paneId);
          if (!op) {
            handledAll = false;
            continue;
          }
          pendingDraftOpsRef.current.delete(newDraft.paneId);
          lifecycle?.admit(newDraft.paneId);
          requestedRoutesRef.current.add(newDraft.paneId);
          if (op.kind === "replace") {
            const replaced = replacePane(current, op.toolPaneId, newDraft.paneId, rowGap());
            const draftEntry = scene.panes.find((pane) => pane.paneId === newDraft.paneId);
            current = draftEntry
              ? {
                  ...replaced,
                  panes: replaced.panes.map((pane) =>
                    pane.paneId === newDraft.paneId
                      ? { ...draftEntry, columnId: pane.columnId }
                      : pane,
                  ),
                }
              : replaced;
            removeToolPane(op.toolPaneId);
            if (op.shouldFocus) focusAfterOp = newDraft.paneId;
          } else if (op.kind === "place") {
            pendingPlacementRef.current.set(newDraft.paneId, {
              value: op.placement,
              expiresAt: now + PENDING_INTENT_TTL_MS,
            });
            if (op.shouldFocus) pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          } else if (op.kind === "dock") {
            pendingDockRef.current.set(newDraft.paneId, {
              anchorPaneId: op.anchorPaneId,
              side: op.side,
              expiresAt: now + PENDING_INTENT_TTL_MS,
            });
            if (op.shouldFocus) pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          } else if (op.kind === "split") {
            pendingSplitRef.current.set(newDraft.paneId, {
              value: { anchorPaneId: op.anchorPaneId, position: op.position },
              expiresAt: now + PENDING_INTENT_TTL_MS,
            });
            if (op.shouldFocus) pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          } else if (op.kind === "focus") {
            pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          }
        }
        if (handledAll && newDrafts.length === panes.length - previous.length) {
          workspace.restoreLayout(fitSplits(current), {
            keepPresentation: true,
            ...(animateRearrangement ? { animateRearrangement: true } : {}),
          });
          if (focusAfterOp) {
            workspace.focusPane(focusAfterOp, {
              exitOverview: workspace.getSnapshot().presentationMode === "overview",
            });
          }
          return;
        }
      }
      for (const { from, to } of takeChatSwaps()) {
        lifecycle?.admit(to);
        const column = current.columns.find((candidate) =>
          candidate.cells.some((cell) => cell.paneId === from),
        );
        if (!column) continue;
        if (selectedId === from && pendingFocusPaneIdRef.current === null)
          pendingFocusPaneIdRef.current = to;
        if (panes.some((pane) => pane.paneId === to)) {
          current = replacePane(current, from, to, rowGap());
          continue;
        }
        const split = splitPlacementOf(current, from);
        if (split)
          pendingSplitRef.current.set(to, {
            value: split,
            expiresAt: now + PENDING_INTENT_TTL_MS,
          });
        else
          pendingPlacementRef.current.set(to, {
            value: {
              plane: column.planeIndex,
              slot: column.slotIndex ?? column.index,
              heightPx: column.cells.length === 1 ? (column.cells[0]!.heightPx ?? null) : null,
              inserted: true,
            },
            expiresAt: now + PENDING_INTENT_TTL_MS,
          });
      }
      let resolvedSelectedId = selectedId;
      for (const draft of previous) {
        if (draft.surfaceKind !== "draft" || panes.some((pane) => pane.paneId === draft.paneId))
          continue;
        const data = draft.data as WorkspaceDraft;
        const promoted = threadPaneId(data.environmentId, data.threadId);
        const column = current.columns.find((candidate) =>
          candidate.cells.some((cell) => cell.paneId === draft.paneId),
        );
        if (!column) continue;
        if (resolvedSelectedId === draft.paneId) {
          resolvedSelectedId = promoted;
          requestedRoutesRef.current.add(promoted);
        }
        if (panes.some((pane) => pane.paneId === promoted)) {
          lifecycle?.admit(promoted);
          current = replacePane(current, draft.paneId, promoted, rowGap());
          const promotedEntry = scene.panes.find((pane) => pane.paneId === promoted);
          if (promotedEntry) {
            current = {
              ...current,
              panes: current.panes.map((pane) =>
                pane.paneId === promoted ? { ...promotedEntry, columnId: pane.columnId } : pane,
              ),
            };
          }
          continue;
        }
        const split = splitPlacementOf(current, draft.paneId);
        if (split)
          pendingSplitRef.current.set(promoted, {
            value: split,
            expiresAt: now + PENDING_INTENT_TTL_MS,
          });
        else
          pendingPlacementRef.current.set(promoted, {
            value: {
              plane: column.planeIndex,
              slot: column.slotIndex ?? column.index,
              heightPx: column.cells.length === 1 ? (column.cells[0]!.heightPx ?? null) : null,
              inserted: false,
            },
            expiresAt: now + PENDING_INTENT_TTL_MS,
          });
      }
      const added = panes.some((pane) => pane.paneId === pendingFocusPaneIdRef.current)
        ? pendingFocusPaneIdRef.current
        : null;
      const focused =
        panes.find((pane) => pane.paneId === resolvedSelectedId) ??
        panes.find((pane) => pane.paneId === pendingFocusPaneIdRef.current);
      pendingFocusPaneIdRef.current = null;
      const layout = serializeWorkspaceLayout(scene, {
        column: focused?.slotIndex ?? 0,
        row: focused?.planeIndex ?? 0,
        split: 0,
      });
      const groups = stripGroups(layoutMode, panes);
      const beside = new Map<string, string>();
      if (!grouped) {
        const placed = new Set(current.panes.map((pane) => pane.paneId));
        const lastTool = new Map<string, string>();
        for (const pane of panes) {
          if (pane.surfaceKind === "thread" || pane.surfaceKind === "draft") continue;
          const tool = pane.data as ToolPane;
          const owner = threadPaneId(tool.environmentId, tool.threadId);
          const dock = pendingDockRef.current.get(pane.paneId);
          if (!placed.has(pane.paneId) && !pendingPlacementRef.current.has(pane.paneId)) {
            beside.set(pane.paneId, dock?.anchorPaneId ?? lastTool.get(owner) ?? owner);
            if (dock?.side === "new-column") pendingDockRef.current.delete(pane.paneId);
          }
          lastTool.set(owner, pane.paneId);
        }
      }
      const reconciled = reconcilePaneLayout(
        layout,
        current,
        focused?.paneId,
        rowGap(),
        layoutMode,
        groups,
        beside,
      );
      let next = reconciled;
      for (const [paneId, entry] of pendingPlacementRef.current) {
        if (!panes.some((pane) => pane.paneId === paneId)) continue;
        pendingPlacementRef.current.delete(paneId);
        const placement = entry.value;
        next = placePane(next, paneId, placement, {
          focusPaneId: focused?.paneId ?? null,
          inserted: placement.inserted ?? (grouped && !previousById.has(paneId)),
        });
      }
      if (terminalBelow)
        for (const pane of panes) {
          const tool = pane.surfaceKind === "thread" ? null : (pane.data as ToolPane | undefined);
          if (
            !tool ||
            previousById.has(pane.paneId) ||
            pendingSplitRef.current.has(pane.paneId) ||
            toolPaneSurface(tool)?.kind !== "terminal"
          )
            continue;
          pendingSplitRef.current.set(pane.paneId, {
            value: {
              anchorPaneId: threadPaneId(tool.environmentId, tool.threadId),
              position: "below",
            },
            expiresAt: now + PENDING_INTENT_TTL_MS,
          });
        }
      for (const [paneId, entry] of pendingSplitRef.current) {
        if (!panes.some((pane) => pane.paneId === paneId)) continue;
        pendingSplitRef.current.delete(paneId);
        const split = entry.value;
        if (groups && groups.get(paneId) !== groups.get(split.anchorPaneId)) continue;
        next = placePaneInSplit(next, paneId, split, rowGap());
      }
      for (const [paneId, dock] of pendingDockRef.current) {
        if (dock.expiresAt !== undefined && Date.now() >= dock.expiresAt) {
          pendingDockRef.current.delete(paneId);
          continue;
        }
        const moving = panes.find((pane) => pane.paneId === paneId);
        if (!moving) continue;
        const anchor = panes.find((pane) => pane.paneId === dock.anchorPaneId);
        if (
          isGroupGrid(layoutMode) &&
          anchor &&
          dock.destination !== undefined &&
          (anchor.laneGroup?.id ?? null) === dock.destination &&
          (moving.laneGroup?.id ?? null) !== dock.destination
        )
          continue;
        pendingDockRef.current.delete(paneId);
        if (!anchor) continue;
        if (grouped && moving.laneGroup?.id !== anchor.laneGroup?.id) continue;
        if (layoutMode === "group-columns" && dock.side === "new-column") continue;
        next = dockPane(next, paneId, dock.anchorPaneId, dock.side, rowGap());
      }
      if (grouped && next !== reconciled)
        next = reconcilePaneLayout(layout, next, focused?.paneId, rowGap(), layoutMode, groups);
      workspace.restoreLayout(fitSplits(next), {
        keepPresentation: true,
        ...(animateRearrangement ? { animateRearrangement: true } : {}),
      });
      if (added) {
        workspace.focusPane(added, {
          exitOverview: workspace.getSnapshot().presentationMode === "overview",
        });
      }
      return;
    }
    for (const pane of panes) {
      const before = previousById.get(pane.paneId);
      if (
        before &&
        (before.surfaceKind !== pane.surfaceKind || before.subtitle !== pane.subtitle)
      ) {
        if (before.surfaceKind === "draft" && pane.surfaceKind === "thread")
          lifecycle?.admit(pane.paneId);
        workspace.configurePane(pane.paneId, {
          data: pane.data,
          surfaceKind: pane.surfaceKind,
          title: pane.title,
          ...(pane.subtitle === undefined ? {} : { subtitle: pane.subtitle }),
        });
      } else if (pane.title && before?.title !== pane.title) {
        workspace.renamePane(pane.paneId, pane.title);
      }
    }
  }, [
    applyChatTabs,
    fitSplits,
    gridAxes,
    initialPanes,
    layoutMode,
    lifecycle,
    panes,
    panesRef,
    pendingDraftOpsRef,
    removeToolPane,
    requestedRoutesRef,
    rowGap,
    takeChatSwaps,
    terminalBelow,
    workspaceId,
    workspacePaneDefaults,
    workspaceRef,
  ]);

  return useMemo<ReconciliationQueue>(
    () => ({
      enqueueFocus: (paneId) => {
        pendingFocusPaneIdRef.current = paneId;
      },
      enqueuePlacement: (paneId, placement) => {
        pendingPlacementRef.current.set(paneId, {
          value: placement,
          expiresAt: Date.now() + PENDING_INTENT_TTL_MS,
        });
      },
      enqueueSplit: (paneId, split) => {
        pendingSplitRef.current.set(paneId, {
          value: split,
          expiresAt: Date.now() + PENDING_INTENT_TTL_MS,
        });
      },
      enqueueDock: (paneId, dock) => {
        pendingDockRef.current.set(paneId, {
          ...dock,
          expiresAt: dock.expiresAt ?? Date.now() + PENDING_INTENT_TTL_MS,
        });
      },
      cancelDock: (paneId, expected) => {
        if (
          pendingDockRef.current.get(paneId)?.anchorPaneId === expected.anchorPaneId &&
          pendingDockRef.current.get(paneId)?.side === expected.side
        ) {
          pendingDockRef.current.delete(paneId);
        }
      },
      enqueueNewTabHost: (paneId, hostPaneId) => {
        pendingNewTabHostRef.current.set(paneId, {
          value: hostPaneId,
          expiresAt: Date.now() + PENDING_INTENT_TTL_MS,
        });
      },
      consumeNewTabHost: (paneId) => pendingNewTabHostRef.current.delete(paneId),
      recordRippleSlot: (paneId, slot) => {
        pendingRippleColumnsRef.current.set(paneId, {
          value: slot,
          expiresAt: Date.now() + PENDING_INTENT_TTL_MS,
        });
      },
    }),
    [],
  );
}
