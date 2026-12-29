import type {
  OnirigiriLayout,
  OnirigiriWorkspaceHandle,
  WorkspacePane,
} from "@riteofstring/onirigiri";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { agentControlledBrowserCloseConfirmation } from "@t3tools/web/src/components/ChatView.logic";
import { closePreviewSession } from "@t3tools/web/src/components/preview/closePreviewSession";
import { confirmTerminalClose } from "@t3tools/web/src/lib/terminalCloseConfirm";
import { readLocalApi } from "@t3tools/web/src/localApi";
import { readThreadPreviewState } from "@t3tools/web/src/previewStateStore";
import { closeTerminalSurface } from "@t3tools/web/src/rightPanelStore";
import { readThreadShells } from "@t3tools/web/src/state/entities";
import { previewEnvironment } from "@t3tools/web/src/state/preview";
import { terminalEnvironment } from "@t3tools/web/src/state/terminal";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { detachChat, type ChatTabChange, type ChatTabGroups } from "./chatTabs";
import { useAtomCommand } from "@t3tools/web/src/state/use-atom-command";
import {
  toolPaneSurface,
  toolPaneSurfaces,
  type ToolPane,
  type useToolPanes,
} from "./useToolPanes";
import {
  threadPaneId,
  type ThreadPaneData,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";
import type { ReconciliationQueue } from "./usePaneReconciliation";
import type { WorkspaceRouter } from "./useWorkspaceRouting";

function withoutPane(panes: ReadonlySet<string>, paneId: string) {
  if (!panes.has(paneId)) return panes;
  const next = new Set(panes);
  next.delete(paneId);
  return next;
}

export interface UseWorkspaceCloseOptions {
  rippleDelete: boolean;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  panesRef: RefObject<readonly WorkspacePaneDefinition[] | null>;
  routePaneIdRef: RefObject<string | null>;
  requestedRoutesRef: RefObject<Set<string>>;
  reconciliationQueue: ReconciliationQueue;
  toolController: ReturnType<typeof useToolPanes>;
  removeToolPane: (paneId: string) => void;
  settleThread: (ref: ReturnType<typeof scopeThreadRef>) => unknown;
  applyChatTabs: (update: (groups: ChatTabGroups) => ChatTabChange) => ChatTabChange;
  setDismissedPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  setOpenedSettledPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  router: WorkspaceRouter;
}

export function useWorkspaceClose({
  rippleDelete,
  workspaceRef,
  panesRef,
  routePaneIdRef,
  requestedRoutesRef,
  reconciliationQueue,
  toolController,
  removeToolPane,
  settleThread,
  applyChatTabs,
  setDismissedPaneIds,
  setOpenedSettledPaneIds,
  router,
}: UseWorkspaceCloseOptions) {
  const closingToolPanesRef = useRef(new Set<string>());
  const [closingToolPanes, setClosingToolPanes] = useState<ReadonlySet<string>>(() => new Set());
  const isPaneClosing = useCallback(
    (paneId: string) => closingToolPanesRef.current.has(paneId),
    [],
  );

  const settleThreadRef = useRef(settleThread);
  useEffect(() => {
    settleThreadRef.current = settleThread;
  }, [settleThread]);

  const closeTerminal = useAtomCommand(terminalEnvironment.close, "terminal close");
  const closePreview = useAtomCommand(previewEnvironment.close, "preview close");

  const settleChatPane = useCallback((paneId: string) => {
    const thread = readThreadShells().find(
      (candidate) => threadPaneId(candidate.environmentId, candidate.id) === paneId,
    );
    if (!thread || thread.settledOverride === "settled") return;
    void settleThreadRef.current(scopeThreadRef(thread.environmentId, thread.id));
  }, []);

  const recordRippleColumns = useCallback(
    (paneIds: ReadonlySet<string>, layoutSnapshot?: OnirigiriLayout) => {
      const layout = layoutSnapshot ?? workspaceRef.current?.getLayout();
      if (!layout || paneIds.size === 0) return;
      for (const column of layout.columns) {
        if (
          column.cells.length > 0 &&
          column.cells.every((cell) => cell.paneId !== null && paneIds.has(cell.paneId))
        ) {
          const slot = {
            planeIndex: column.planeIndex,
            slotIndex: column.slotIndex ?? column.index,
          };
          for (const cell of column.cells) {
            if (cell.paneId) reconciliationQueue.recordRippleSlot(cell.paneId, slot);
          }
        }
      }
    },
    [reconciliationQueue, workspaceRef],
  );

  const closeWorkspacePane = useCallback(
    async (pane: WorkspacePane, ripple: boolean, onClosed?: (paneId: string) => void) => {
      const tool: ToolPane | undefined = toolController
        .getPanes()
        .find((candidate) => candidate.paneId === pane.paneId);
      if (!tool) {
        if (pane.surfaceKind !== "thread" && pane.surfaceKind !== "draft") return false;
        if (ripple) recordRippleColumns(new Set([pane.paneId]));
        onClosed?.(pane.paneId);
        if (pane.surfaceKind === "thread") {
          toolController.rememberClosedChat(pane.paneId);
          settleChatPane(pane.paneId);
        }
        applyChatTabs((groups) => detachChat(groups, pane.paneId));
        setOpenedSettledPaneIds((current) => withoutPane(current, pane.paneId));
        setDismissedPaneIds((current) => new Set([...current, pane.paneId]));
        if (pane.surfaceKind === "draft" && routePaneIdRef.current === pane.paneId) {
          const layout = workspaceRef.current?.getLayout();
          const candidateId = (() => {
            if (!layout) return null;
            const col = layout.columns.find((c) =>
              c.cells.some((cell) => cell.paneId === pane.paneId),
            );
            const sameCol = col?.cells.find(
              (cell) => cell.paneId && cell.paneId !== pane.paneId,
            )?.paneId;
            if (sameCol) return sameCol;
            if (col) {
              const colSlot = col.slotIndex ?? col.index;
              const sameRow = layout.columns
                .filter((c) => c !== col && c.planeIndex === col.planeIndex)
                .toSorted(
                  (a, b) =>
                    Math.abs((a.slotIndex ?? a.index) - colSlot) -
                    Math.abs((b.slotIndex ?? b.index) - colSlot),
                );
              const neighbor = sameRow[0]?.cells.find((cell) => cell.paneId)?.paneId;
              if (neighbor) return neighbor;
            }
            return (
              layout.columns
                .flatMap((c) => c.cells)
                .find((cell) => cell.paneId && cell.paneId !== pane.paneId)?.paneId ?? null
            );
          })();
          const owner = candidateId
            ? (toolController.getPanes().find((candidate) => candidate.paneId === candidateId) ??
              (panesRef.current?.find(
                (candidate) =>
                  candidate.paneId === candidateId && candidate.surfaceKind === "thread",
              )?.data as ThreadPaneData | undefined))
            : undefined;
          if (!owner) {
            void router.navigate({ to: "/" });
          } else {
            requestedRoutesRef.current.add(threadPaneId(owner.environmentId, owner.threadId));
            void router.navigate({
              to: "/$environmentId/$threadId",
              params: { environmentId: owner.environmentId, threadId: owner.threadId },
            });
          }
        }
        return false;
      }
      if (isPaneClosing(tool.paneId)) return false;
      closingToolPanesRef.current.add(tool.paneId);
      setClosingToolPanes(new Set(closingToolPanesRef.current));
      toolController.recordUserAction(tool);
      try {
        const surface = toolPaneSurface(tool);
        if (surface?.kind === "terminal") {
          if (
            !(await confirmTerminalClose(
              [
                surface.activeTerminalId,
                ...surface.terminalIds.filter((id) => id !== surface.activeTerminalId),
              ],
              window,
            ))
          )
            return false;
          for (const terminalId of surface.terminalIds) {
            const closed = await closeTerminal({
              environmentId: tool.environmentId,
              input: { threadId: tool.threadId, terminalId, deleteHistory: true },
            });
            if (closed._tag !== "Success") return false;
            toolController.updateSurface(tool.paneId, (current) => {
              if (current.kind !== "terminal") return current;
              return closeTerminalSurface(current, terminalId) ?? current;
            });
          }
        }
        if (surface?.kind === "preview" && surface.resourceId) {
          const preview = readThreadPreviewState(tool);
          const confirmation = agentControlledBrowserCloseConfirmation(
            [surface],
            preview.desktopByTabId,
          );
          if (
            confirmation &&
            !(await readLocalApi()?.dialogs.confirm(confirmation, { variant: "destructive" }))
          )
            return false;
          const closed = await closePreviewSession({
            closePreview,
            threadRef: tool,
            tabId: surface.resourceId,
            snapshot: preview.sessions[surface.resourceId] ?? null,
          });
          if (closed._tag !== "Success") return false;
        }
        if (ripple) recordRippleColumns(new Set([tool.paneId]));
        onClosed?.(tool.paneId);
        const surfaces = toolPaneSurfaces(
          toolController.getPanes().find((candidate) => candidate.paneId === tool.paneId) ?? tool,
        );
        if (surfaces.length === 0) removeToolPane(tool.paneId);
        for (const entry of surfaces) toolController.closeTab(tool.paneId, entry.id);
        return false;
      } finally {
        closingToolPanesRef.current.delete(tool.paneId);
        setClosingToolPanes(new Set(closingToolPanesRef.current));
      }
    },
    [
      applyChatTabs,
      closePreview,
      closeTerminal,
      isPaneClosing,
      panesRef,
      recordRippleColumns,
      removeToolPane,
      requestedRoutesRef,
      routePaneIdRef,
      router,
      setDismissedPaneIds,
      setOpenedSettledPaneIds,
      settleChatPane,
      toolController,
      workspaceRef,
    ],
  );

  const onPaneClose = useCallback(
    (pane: WorkspacePane) => closeWorkspacePane(pane, rippleDelete),
    [closeWorkspacePane, rippleDelete],
  );

  const onCloseSelectedOverview = useCallback(
    async (paneIds: ReadonlySet<string>, ripple: boolean) => {
      const scene = workspaceRef.current?.getScene();
      const targets = [...paneIds]
        .map((paneId) => scene?.paneById.get(paneId))
        .filter((pane): pane is WorkspacePane => pane !== undefined);
      if (targets.length === 0) return;
      const layoutBeforeClose = workspaceRef.current?.getLayout();
      const closedIds = new Set<string>();
      for (const pane of targets) {
        await closeWorkspacePane(pane, false, (id) => closedIds.add(id));
      }
      if (ripple && closedIds.size > 0) recordRippleColumns(closedIds, layoutBeforeClose);
    },
    [closeWorkspacePane, recordRippleColumns, workspaceRef],
  );

  return {
    closingToolPanes,
    isPaneClosing,
    settleChatPane,
    onPaneClose,
    onCloseSelectedOverview,
  };
}
