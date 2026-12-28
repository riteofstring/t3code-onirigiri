import type { OnirigiriLayout, OnirigiriWorkspaceHandle } from "@riteofstring/onirigiri";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { openCommandPalette } from "@t3tools/web/src/commandPaletteBus";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import type { useNewThreadHandler } from "@t3tools/web/src/hooks/useHandleNewThread";
import { useScratchProject } from "@t3tools/web/src/hooks/useScratchProject";
import { readProjects, readThreadShell, readThreadShells } from "@t3tools/web/src/state/entities";
import { usePrimaryEnvironmentId } from "@t3tools/web/src/state/environments";
import { useCallback, useEffect, useRef, type RefObject } from "react";

import type { EmptySpot } from "./EmptySpotPanes";
import type { useDraftCreation } from "./useDraftCreation";
import type { ReconciliationQueue } from "./usePaneReconciliation";
import type { ToolPane, useToolPanes } from "./useToolPanes";
import type {
  ThreadPaneData,
  WorkspaceDraft,
  WorkspaceLayoutMode,
  WorkspacePaneDefinition,
} from "./useWorkspacePanes";
import {
  cycleColumnWidth,
  isGroupGrid,
  placePane,
  pullPane,
  replacePane,
  splitPlacementOf,
  usesSidebarGroups,
} from "./workspaceLayout";

const MIN_COLUMN_WIDTH = 360;

function latestThread(environmentId: EnvironmentId, projectId?: ProjectId) {
  return readThreadShells()
    .filter(
      (thread) =>
        thread.environmentId === environmentId &&
        (projectId === undefined || thread.projectId === projectId) &&
        thread.archivedAt === null,
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

function stripGroups(mode: string, panes: readonly WorkspacePaneDefinition[]) {
  return mode === "group-strip"
    ? new Map(panes.map((pane) => [pane.paneId, pane.laneGroup?.id ?? null]))
    : undefined;
}

export interface UseWorkspacePaneCreationOptions {
  active: boolean;
  layoutMode: WorkspaceLayoutMode;
  focusOnClick: boolean;
  fullScreen: boolean;
  columnWidthCap: number | undefined;
  paneViewport: { width: number; height: number } | null;
  panes: readonly WorkspacePaneDefinition[] | null;
  panesRef: RefObject<readonly WorkspacePaneDefinition[] | null>;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  focusedPaneIdRef: RefObject<string | null>;
  requestedRoutesRef: RefObject<Set<string>>;
  reconciliationQueue: ReconciliationQueue;
  toolController: ReturnType<typeof useToolPanes>;
  newThread: ReturnType<typeof useNewThreadHandler>;
  createDraftPane: ReturnType<typeof useDraftCreation>["createDraftPane"];
  fitSplits: (layout: OnirigiriLayout) => OnirigiriLayout;
  rowGap: () => number;
}

export function useWorkspacePaneCreation({
  active,
  layoutMode,
  focusOnClick,
  fullScreen,
  columnWidthCap,
  paneViewport,
  panes,
  panesRef,
  workspaceRef,
  focusedPaneIdRef,
  requestedRoutesRef,
  reconciliationQueue,
  toolController,
  newThread,
  createDraftPane,
  fitSplits,
  rowGap,
}: UseWorkspacePaneCreationOptions) {
  const { addEmpty, getPanes, remove } = toolController;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();

  const resolveDraftProject = useCallback(
    (paneId: string | null | undefined) => {
      for (const candidateId of [paneId, focusedPaneIdRef.current]) {
        if (!candidateId) continue;
        const pane = workspaceRef.current?.getScene().paneById.get(candidateId);
        if (pane?.surfaceKind === "draft") {
          const draft = pane.data as WorkspaceDraft;
          return scopeProjectRef(draft.environmentId, draft.projectId);
        }
      }
      const anyDraft = panesRef.current?.find((pane) => pane.surfaceKind === "draft");
      if (anyDraft) {
        const draft = anyDraft.data as WorkspaceDraft;
        return scopeProjectRef(draft.environmentId, draft.projectId);
      }
      const firstProject = readProjects()[0];
      return firstProject
        ? scopeProjectRef(firstProject.environmentId, firstProject.id)
        : undefined;
    },
    [focusedPaneIdRef, panesRef, workspaceRef],
  );

  const startNewEmptyWorkspacePane = useCallback(() => {
    const envId = scratchEnvironmentId(primaryEnvironmentId);
    if (envId) void startScratchThread(envId, { fresh: true });
    else {
      const firstProject = readProjects()[0];
      if (firstProject) {
        void newThread(scopeProjectRef(firstProject.environmentId, firstProject.id), {
          fresh: true,
        });
      } else {
        openCommandPalette({ open: "add-project" });
      }
    }
  }, [newThread, primaryEnvironmentId, scratchEnvironmentId, startScratchThread]);

  const autoOpenedEmptyChatRef = useRef(false);
  useEffect(() => {
    if (!active || panes === null) return;
    if (panes.length > 0) {
      autoOpenedEmptyChatRef.current = false;
      return;
    }
    if (autoOpenedEmptyChatRef.current) return;
    const envId = scratchEnvironmentId(primaryEnvironmentId);
    if (envId) {
      autoOpenedEmptyChatRef.current = true;
      void startScratchThread(envId, { fresh: true });
      return;
    }
    const firstProject = readProjects()[0];
    if (firstProject) {
      autoOpenedEmptyChatRef.current = true;
      void newThread(scopeProjectRef(firstProject.environmentId, firstProject.id), {
        fresh: true,
      });
    }
  }, [active, newThread, panes, primaryEnvironmentId, scratchEnvironmentId, startScratchThread]);

  const resolvePaneOwner = useCallback(
    (
      paneId: string | null | undefined,
    ): { owner: ThreadPaneData; after: string | null } | undefined => {
      if (!paneId) return undefined;
      const tool = getPanes().find((pane) => pane.paneId === paneId);
      if (tool) return { owner: tool, after: tool.paneId };
      const pane = workspaceRef.current?.getScene().paneById.get(paneId);
      if (pane?.surfaceKind === "thread")
        return { owner: pane.data as ThreadPaneData, after: null };
      if (pane?.surfaceKind !== "draft") return undefined;
      const draft = pane.data as WorkspaceDraft;
      const latest = latestThread(draft.environmentId, draft.projectId);
      return latest
        ? { owner: { environmentId: latest.environmentId, threadId: latest.id }, after: null }
        : undefined;
    },
    [getPanes, workspaceRef],
  );

  const addPaneBeside = useCallback(
    (paneId: string | null) => {
      const resolved = resolvePaneOwner(paneId);
      if (!resolved) {
        const project = resolveDraftProject(paneId);
        if (!project) {
          startNewEmptyWorkspacePane();
          return;
        }
        const op =
          paneId && !usesSidebarGroups(layoutMode)
            ? ({
                kind: "dock",
                anchorPaneId: paneId,
                side: "new-column",
                shouldFocus: true,
              } as const)
            : ({ kind: "focus" } as const);
        void createDraftPane({
          project,
          op,
          onUnconsumed: (added) => {
            if (op.kind === "dock") {
              reconciliationQueue.enqueueDock(added, {
                anchorPaneId: paneId!,
                side: "new-column",
              });
            }
            reconciliationQueue.enqueueFocus(added);
          },
        });
        return;
      }
      const added = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      reconciliationQueue.enqueueFocus(added);
      if (paneId && !usesSidebarGroups(layoutMode))
        reconciliationQueue.enqueueDock(added, { anchorPaneId: paneId, side: "new-column" });
    },
    [
      addEmpty,
      createDraftPane,
      layoutMode,
      reconciliationQueue,
      resolveDraftProject,
      resolvePaneOwner,
      startNewEmptyWorkspacePane,
    ],
  );

  const selectPaneProject = useCallback(
    (tool: ToolPane, project: { environmentId: EnvironmentId; id: ProjectId }) => {
      const latest = latestThread(project.environmentId, project.id);
      if (latest) {
        toolController.attachEmpty(tool.paneId, {
          environmentId: latest.environmentId,
          threadId: latest.id,
        });
        return;
      }
      const owner =
        project.environmentId === tool.environmentId
          ? tool.threadId
          : latestThread(project.environmentId)?.id;
      if (owner)
        toolController.attachEmpty(tool.paneId, {
          environmentId: project.environmentId,
          threadId: owner,
          projectId: project.id,
        });
    },
    [toolController],
  );

  const startChatInPane = useCallback(
    async (tool: ToolPane) => {
      const shell = readThreadShell(scopeThreadRef(tool.environmentId, tool.threadId));
      if (!shell) return;
      const layout = workspaceRef.current?.getLayout();
      const column = layout?.columns.find((candidate) =>
        candidate.cells.some((cell) => cell.paneId === tool.paneId),
      );
      const shouldFocus =
        focusOnClick || workspaceRef.current?.getSnapshot().focusedPaneId === tool.paneId;
      const project = scopeProjectRef(tool.environmentId, tool.projectId ?? shell.projectId);
      const rowSibling =
        column === undefined
          ? undefined
          : layout?.columns
              .filter((candidate) =>
                layoutMode === "group-columns"
                  ? (candidate.slotIndex ?? candidate.index) === (column.slotIndex ?? column.index)
                  : candidate.planeIndex === column.planeIndex,
              )
              .flatMap((candidate) => candidate.cells)
              .map((cell) =>
                cell.paneId && cell.paneId !== tool.paneId
                  ? panesRef.current?.find((p) => p.paneId === cell.paneId)
                  : undefined,
              )
              .find((candidate) => candidate?.laneGroup !== undefined);
      const group =
        rowSibling?.laneGroup ?? panesRef.current?.find((p) => p.paneId === tool.paneId)?.laneGroup;
      const replaceOp = { kind: "replace", toolPaneId: tool.paneId, shouldFocus } as const;
      const result = await createDraftPane({
        project,
        op: replaceOp,
        ...(isGroupGrid(layoutMode) && group ? { group } : {}),
        suppressRouteFocus: !shouldFocus,
      });
      if (!result || result.alreadyConsumed) return;
      const draftId = result.paneId;
      if (shouldFocus) reconciliationQueue.enqueueFocus(draftId);
      const split = layout && splitPlacementOf(layout, tool.paneId);
      if (split) reconciliationQueue.enqueueSplit(draftId, split);
      else if (column)
        reconciliationQueue.enqueuePlacement(draftId, {
          plane: column.planeIndex,
          slot: column.slotIndex ?? column.index,
          heightPx: column.cells.length === 1 ? (column.cells[0]!.heightPx ?? null) : null,
          inserted: false,
        });
      const liveWorkspace = workspaceRef.current;
      const liveLayout = liveWorkspace?.getLayout();
      if (
        liveWorkspace &&
        liveLayout &&
        liveLayout.columns.some((c) => c.cells.some((cell) => cell.paneId === tool.paneId)) &&
        liveLayout.columns.some((c) => c.cells.some((cell) => cell.paneId === draftId))
      ) {
        liveWorkspace.restoreLayout(
          fitSplits(replacePane(liveLayout, tool.paneId, draftId, rowGap())),
          { keepPresentation: true },
        );
        if (shouldFocus) liveWorkspace.focusPane(draftId);
      }
      remove(tool.paneId);
    },
    [
      createDraftPane,
      fitSplits,
      focusOnClick,
      layoutMode,
      panesRef,
      reconciliationQueue,
      remove,
      rowGap,
      workspaceRef,
    ],
  );

  const addPaneAt = useCallback(
    (spot: EmptySpot) => {
      const resolved =
        resolvePaneOwner(spot.ownerPaneId) ??
        resolvePaneOwner(focusedPaneIdRef.current) ??
        resolvePaneOwner(panesRef.current?.find((pane) => pane.surfaceKind === "thread")?.paneId);
      if (!resolved) {
        const project = resolveDraftProject(spot.ownerPaneId);
        if (!project) {
          startNewEmptyWorkspacePane();
          return;
        }
        const placeOp = {
          kind: "place",
          placement: spot.placement,
          shouldFocus: focusOnClick,
        } as const;
        void createDraftPane({
          project,
          op: placeOp,
          suppressRouteFocus: !focusOnClick,
          onUnconsumed: (paneId) => {
            reconciliationQueue.enqueuePlacement(paneId, spot.placement);
            const liveWorkspace = workspaceRef.current;
            const liveLayout = liveWorkspace?.getLayout();
            if (
              liveWorkspace &&
              liveLayout &&
              liveLayout.columns.some((c) => c.cells.some((cell) => cell.paneId === paneId))
            ) {
              liveWorkspace.restoreLayout(
                placePane(liveLayout, paneId, spot.placement, {
                  focusPaneId: liveWorkspace.getSnapshot().focusedPaneId,
                  inserted: spot.placement.inserted ?? false,
                }),
                { keepPresentation: true },
              );
              if (focusOnClick) liveWorkspace.focusPane(paneId);
              else requestedRoutesRef.current.add(paneId);
            } else if (focusOnClick) {
              reconciliationQueue.enqueueFocus(paneId);
            } else {
              requestedRoutesRef.current.add(paneId);
            }
          },
        });
        return;
      }
      const paneId = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      reconciliationQueue.enqueuePlacement(paneId, spot.placement);
      if (focusOnClick && workspaceRef.current?.getSnapshot().presentationMode === "overview")
        reconciliationQueue.enqueueFocus(paneId);
    },
    [
      addEmpty,
      createDraftPane,
      focusOnClick,
      focusedPaneIdRef,
      panesRef,
      reconciliationQueue,
      requestedRoutesRef,
      resolveDraftProject,
      resolvePaneOwner,
      startNewEmptyWorkspacePane,
      workspaceRef,
    ],
  );

  const addPaneBelow = useCallback(
    (paneId: string | null) => {
      const resolved = resolvePaneOwner(paneId);
      if (!resolved || !paneId) {
        if (!paneId) return;
        const project = resolveDraftProject(paneId);
        if (!project) return;
        const splitOp = {
          kind: "split",
          anchorPaneId: paneId,
          position: "below",
          shouldFocus: true,
        } as const;
        void createDraftPane({
          project,
          op: splitOp,
          onUnconsumed: (added) => {
            reconciliationQueue.enqueueSplit(added, { anchorPaneId: paneId, position: "below" });
            reconciliationQueue.enqueueFocus(added);
          },
        });
        return;
      }
      const added = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      reconciliationQueue.enqueueSplit(added, { anchorPaneId: paneId, position: "below" });
      reconciliationQueue.enqueueFocus(added);
    },
    [addEmpty, createDraftPane, reconciliationQueue, resolveDraftProject, resolvePaneOwner],
  );

  const pullFocusedPane = useCallback(
    (side: "left" | "right") => {
      const workspace = workspaceRef.current;
      const paneId = workspace?.getSnapshot().focusedPaneId;
      if (!workspace || !paneId) return;
      const layout = workspace.getLayout();
      if (layoutMode === "group-columns") {
        toastManager.add({
          type: "info",
          title: "Use Split down to keep chats in their sidebar column.",
        });
        return;
      }
      const next = pullPane(
        layout,
        paneId,
        side,
        rowGap(),
        stripGroups(layoutMode, panesRef.current ?? []),
      );
      if (next !== layout) workspace.restoreLayout(fitSplits(next), { keepPresentation: true });
    },
    [fitSplits, layoutMode, panesRef, rowGap, workspaceRef],
  );

  const cycleFocusedColumnWidth = useCallback(() => {
    const workspace = workspaceRef.current;
    const paneId = workspace?.getSnapshot().focusedPaneId;
    if (!workspace || !paneId || !paneViewport) return;
    const layout = workspace.getLayout();
    const available = paneViewport.width;
    const next = cycleColumnWidth(layout, paneId, {
      available,
      minimum: MIN_COLUMN_WIDTH,
      maximum: fullScreen ? available : Math.min(available, columnWidthCap ?? available),
    });
    if (next !== layout) workspace.restoreLayout(next, { keepPresentation: true });
  }, [columnWidthCap, fullScreen, paneViewport, workspaceRef]);

  return {
    startNewEmptyWorkspacePane,
    addPaneBeside,
    selectPaneProject,
    startChatInPane,
    addPaneAt,
    addPaneBelow,
    pullFocusedPane,
    cycleFocusedColumnWidth,
  };
}
