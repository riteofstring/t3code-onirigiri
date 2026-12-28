import type { OnirigiriWorkspaceHandle } from "@riteofstring/onirigiri";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { contextMenuSourceOf } from "@t3tools/web/src/contextMenuSource";
import { writeTextToClipboard } from "@t3tools/web/src/hooks/useCopyToClipboard";
import type { useNewThreadHandler } from "@t3tools/web/src/hooks/useHandleNewThread";
import { readLocalApi } from "@t3tools/web/src/localApi";
import { readThreadShell } from "@t3tools/web/src/state/entities";
import { mSource, msg } from "gt-react";
import {
  useCallback,
  useMemo,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  chatTabGroupOf,
  detachChat,
  joinChat,
  moveChatTab,
  stepChatTab,
  type ChatTabChange,
  type ChatTabGroups,
} from "./chatTabs";
import {
  beginTabDrag,
  splitAvailability,
  type TabDragHandlers,
  type TabDragSource,
} from "./tabDrag";
import { tabMenuItems, type TabMenuSource } from "./tabMenu";
import type { ReconciliationQueue } from "./usePaneReconciliation";
import { canTakeTab, toolPaneSurface, type ToolPane, type useToolPanes } from "./useToolPanes";
import {
  draftPaneId,
  type ThreadPaneData,
  type WorkspaceDraft,
  type WorkspaceLayoutMode,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";
import type { WorkspaceCommand } from "./workspaceCommands";
import type { DockSide } from "./workspaceLayout";

const GROUP_DOCK_TIMEOUT_MS = 15_000;

function withoutPane(panes: ReadonlySet<string>, paneId: string) {
  if (!panes.has(paneId)) return panes;
  const next = new Set(panes);
  next.delete(paneId);
  return next;
}

export interface UseWorkspaceTabActionsOptions {
  layoutMode: WorkspaceLayoutMode;
  terminalBelow: boolean;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  panesRef: RefObject<readonly WorkspacePaneDefinition[] | null>;
  reconciliationQueue: ReconciliationQueue;
  toolController: ReturnType<typeof useToolPanes>;
  chatTabGroupsRef: RefObject<ChatTabGroups>;
  applyChatTabs: (update: (groups: ChatTabGroups) => ChatTabChange) => ChatTabChange;
  dropChatSwapsTo: (predicate: (paneId: string) => boolean) => void;
  setDismissedPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  setOpenedSettledPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  settleChatPane: (paneId: string) => void;
  isPaneClosing: (paneId: string) => boolean;
  focusSurfacePane: (paneId: string) => void;
  newThread: ReturnType<typeof useNewThreadHandler>;
  onDock: (
    paneId: string,
    anchorPaneId: string,
    remainingHost?: string,
  ) => { destination: string | null; result: Promise<boolean> } | null | undefined;
}

export function useWorkspaceTabActions({
  layoutMode,
  terminalBelow,
  workspaceRef,
  panesRef,
  reconciliationQueue,
  toolController,
  chatTabGroupsRef,
  applyChatTabs,
  dropChatSwapsTo,
  setDismissedPaneIds,
  setOpenedSettledPaneIds,
  settleChatPane,
  isPaneClosing,
  focusSurfacePane,
  newThread,
  onDock,
}: UseWorkspaceTabActionsOptions) {
  const {
    addEmpty,
    closeTab: closeToolTab,
    getHiddenPanes,
    getPanes,
    hidePanes,
    moveTab: moveToolTab,
    recordUserAction,
    rememberClosedChat,
    restorePanes,
    selectTab: selectToolTab,
    subscribe: subscribeToolPanes,
    transferTab,
  } = toolController;

  const chatPane = useCallback(
    (paneId: string) =>
      panesRef.current?.find(
        (pane) =>
          pane.paneId === paneId && (pane.surfaceKind === "thread" || pane.surfaceKind === "draft"),
      ) ?? null,
    [panesRef],
  );

  const closeChatTab = useCallback(
    (paneId: string) => {
      rememberClosedChat(paneId);
      settleChatPane(paneId);
      applyChatTabs((groups) => detachChat(groups, paneId));
      dropChatSwapsTo((id) => id === paneId);
      setOpenedSettledPaneIds((current) => withoutPane(current, paneId));
      setDismissedPaneIds((current) => new Set([...current, paneId]));
    },
    [
      applyChatTabs,
      dropChatSwapsTo,
      rememberClosedChat,
      setDismissedPaneIds,
      setOpenedSettledPaneIds,
      settleChatPane,
    ],
  );

  const newChatTab = useCallback(
    async (paneId: string) => {
      const pane = chatPane(paneId);
      if (!pane) return;
      const data = pane.data as ThreadPaneData;
      const owner =
        pane.surfaceKind === "draft"
          ? (pane.data as WorkspaceDraft)
          : readThreadShell(scopeThreadRef(data.environmentId, data.threadId));
      if (!owner) return;
      const host = chatTabGroupOf(chatTabGroupsRef.current, paneId)?.activeId ?? paneId;
      let createdPaneId: string | null = null;
      let draft: Awaited<ReturnType<typeof newThread>>;
      try {
        draft = await newThread(scopeProjectRef(data.environmentId, owner.projectId), {
          fresh: true,
          ...(owner.group ? { group: owner.group } : {}),
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: data.environmentId, ...created });
            reconciliationQueue.enqueueNewTabHost(createdPaneId, host);
          },
        });
      } catch (error) {
        if (createdPaneId) reconciliationQueue.consumeNewTabHost(createdPaneId);
        toastManager.add({
          type: "error",
          title: "Could not create a new chat tab",
          description: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      if (!draft) {
        if (createdPaneId) reconciliationQueue.consumeNewTabHost(createdPaneId);
        return;
      }
      const draftId = draftPaneId({ environmentId: data.environmentId, ...draft });
      if (!reconciliationQueue.consumeNewTabHost(draftId)) return;
      reconciliationQueue.enqueueFocus(draftId);
      applyChatTabs((groups) => joinChat(groups, host, draftId));
    },
    [applyChatTabs, chatPane, chatTabGroupsRef, newThread, reconciliationQueue],
  );

  const tabIntoNeighbour = useCallback(
    (side: "left" | "right") => {
      const workspace = workspaceRef.current;
      const paneId = workspace?.getSnapshot().focusedPaneId;
      if (!workspace || !paneId || !chatPane(paneId)) return false;
      const layout = workspace.getLayout();
      const column = layout.columns.find((candidate) =>
        candidate.cells.some((cell) => cell.paneId === paneId),
      );
      if (!column) return false;
      const split = column.cells.findIndex((cell) => cell.paneId === paneId);
      const step = side === "left" ? -1 : 1;
      const neighbour = layout.columns.find(
        (candidate) =>
          candidate.planeIndex === column.planeIndex &&
          (candidate.slotIndex ?? candidate.index) === (column.slotIndex ?? column.index) + step,
      );
      const target = neighbour?.cells[Math.min(split, neighbour.cells.length - 1)]?.paneId ?? null;
      if (!target || !chatPane(target)) return false;
      applyChatTabs((groups) => joinChat(groups, target, paneId));
      return true;
    },
    [applyChatTabs, chatPane, workspaceRef],
  );

  const toggleThreadToolPanes = useCallback(
    (ref: ScopedThreadRef, kind: "terminal" | "side") => {
      const chat = panesRef.current?.find(
        (pane) =>
          (pane.surfaceKind === "thread" || pane.surfaceKind === "draft") &&
          (pane.data as ThreadPaneData).environmentId === ref.environmentId &&
          (pane.data as ThreadPaneData).threadId === ref.threadId,
      );
      if (chat?.surfaceKind === "draft") return true;
      const fits = (pane: ToolPane) =>
        pane.environmentId === ref.environmentId &&
        pane.threadId === ref.threadId &&
        (toolPaneSurface(pane)?.kind === "terminal") === (kind === "terminal");
      const shown = getPanes().filter((pane) => fits(pane) && !isPaneClosing(pane.paneId));
      if (shown.length > 0) {
        recordUserAction(ref);
        hidePanes(shown.map((pane) => pane.paneId));
        return true;
      }
      const side = kind === "terminal" && terminalBelow ? "below" : "new-column";
      const hidden = getHiddenPanes().filter(fits);
      const opened =
        hidden.length > 0
          ? hidden.map((pane) => pane.paneId)
          : kind === "side"
            ? [addEmpty(ref, null)]
            : [];
      if (opened.length === 0) return false;
      recordUserAction(ref);
      if (chat)
        opened.forEach((paneId, index) =>
          reconciliationQueue.enqueueDock(paneId, {
            anchorPaneId: opened[index - 1] ?? chat.paneId,
            side,
          }),
        );
      reconciliationQueue.enqueueFocus(opened[0]!);
      if (hidden.length > 0) restorePanes(opened);
      return true;
    },
    [
      addEmpty,
      getHiddenPanes,
      getPanes,
      hidePanes,
      isPaneClosing,
      panesRef,
      reconciliationQueue,
      recordUserAction,
      restorePanes,
      terminalBelow,
    ],
  );

  const surfaceToggles = useMemo(
    () => ({
      toggleSidePane: (ref: ScopedThreadRef) => void toggleThreadToolPanes(ref, "side"),
      toggleTerminal: (ref: ScopedThreadRef) => toggleThreadToolPanes(ref, "terminal"),
      terminalShown: {
        subscribe: subscribeToolPanes,
        get: (ref: ScopedThreadRef) =>
          getPanes().some(
            (pane) =>
              pane.environmentId === ref.environmentId &&
              pane.threadId === ref.threadId &&
              toolPaneSurface(pane)?.kind === "terminal",
          ),
      },
    }),
    [getPanes, subscribeToolPanes, toggleThreadToolPanes],
  );

  const dockTab = useCallback(
    (source: Pick<TabDragSource, "kind" | "tabId" | "paneId">, anchor: string, side: DockSide) => {
      if (source.kind === "chat") {
        const change = applyChatTabs((groups) => detachChat(groups, source.tabId));
        const anchorPaneId =
          anchor === source.paneId
            ? (change.swaps.find((swap) => swap.from === source.tabId)?.to ?? anchor)
            : anchor;
        const remainingHost =
          anchor === source.paneId
            ? (chatTabGroupOf(change.groups, anchorPaneId)?.hostId ?? anchorPaneId)
            : undefined;
        const move = onDock(source.tabId, anchor, remainingHost);
        const dock = {
          anchorPaneId,
          side,
          ...(move
            ? { destination: move.destination, expiresAt: Date.now() + GROUP_DOCK_TIMEOUT_MS }
            : {}),
        };
        reconciliationQueue.enqueueDock(source.tabId, dock);
        void move?.result.then((success) => {
          if (!success) reconciliationQueue.cancelDock(source.tabId, dock);
        });
        reconciliationQueue.enqueueFocus(source.tabId);
        return;
      }
      const added = transferTab(source.paneId, source.tabId, null);
      if (!added) return;
      reconciliationQueue.enqueueDock(added, { anchorPaneId: anchor, side });
      reconciliationQueue.enqueueFocus(added);
    },
    [applyChatTabs, onDock, reconciliationQueue, transferTab],
  );

  const openTabMenu = useCallback(
    async (source: TabMenuSource, event: ReactMouseEvent<HTMLElement>) => {
      const api = readLocalApi();
      if (!api) return;
      const paneEl = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>(
        "[data-onirigiri-pane-id]",
      );
      const room = paneEl ? splitAvailability(paneEl.getBoundingClientRect()) : undefined;
      const action = await api.contextMenu.show(
        tabMenuItems(source, layoutMode === "group-columns", room),
        { x: event.clientX, y: event.clientY },
        contextMenuSourceOf(event),
      );
      const close = (tabId: string) => {
        if (source.kind === "chat") closeChatTab(tabId);
        else closeToolTab(source.paneId, tabId);
      };
      switch (action) {
        case "split-down":
          dockTab(source, source.paneId, "below");
          return;
        case "split-left":
          dockTab(source, source.paneId, "left");
          return;
        case "split-right":
          dockTab(source, source.paneId, "right");
          return;
        case "new-column":
          dockTab(source, source.paneId, "new-column");
          return;
        case "copy":
          if (source.copyText) {
            void writeTextToClipboard(source.copyText).catch(() => {
              toastManager.add({
                type: "error",
                title:
                  source.kind === "chat"
                    ? mSource(msg`Failed to copy link to the clipboard.`)
                    : mSource(msg`Failed to copy path`),
              });
            });
          }
          return;
        case "close":
          close(source.tabId);
          return;
        case "close-selected":
          for (const tabId of source.selectedIds) close(tabId);
          return;
        case "close-others":
          if (source.kind === "chat") focusSurfacePane(source.tabId);
          else selectToolTab(source.paneId, source.tabId);
          for (const tabId of source.tabIds) if (tabId !== source.tabId) close(tabId);
          return;
      }
    },
    [closeChatTab, closeToolTab, dockTab, focusSurfacePane, layoutMode, selectToolTab],
  );

  const tabDragHandlers = useMemo<TabDragHandlers>(
    () => ({
      accepts: (source, paneId) => {
        const pane = panesRef.current?.find((candidate) => candidate.paneId === paneId);
        if (!pane) return null;
        if (source.kind === "chat")
          return pane.surfaceKind === "thread" || pane.surfaceKind === "draft" ? "tabs" : "split";
        if (paneId === source.paneId) return "tabs";
        const tools = getPanes();
        const from = tools.find((candidate) => candidate.paneId === source.paneId);
        const to = tools.find((candidate) => candidate.paneId === paneId);
        return from && to && canTakeTab(from, to) ? "tabs" : "split";
      },
      drop: (source, target) => {
        if (source.kind === "chat") {
          if (target.kind === "into") {
            const group = chatTabGroupOf(chatTabGroupsRef.current, target.paneId);
            if (group?.tabs.some((tab) => tab.id === source.tabId))
              applyChatTabs((groups) => ({
                groups: moveChatTab(groups, source.tabId, target.index),
                swaps: [],
              }));
            else {
              reconciliationQueue.enqueueFocus(source.tabId);
              applyChatTabs((groups) =>
                joinChat(groups, target.paneId, source.tabId, target.index),
              );
            }
            return;
          }
          dockTab(source, target.paneId, target.side);
          return;
        }
        if (target.kind === "into") {
          if (target.paneId === source.paneId)
            moveToolTab(source.paneId, source.tabId, target.index);
          else
            transferTab(source.paneId, source.tabId, {
              paneId: target.paneId,
              index: target.index,
            });
          return;
        }
        dockTab(source, target.paneId, target.side);
      },
    }),
    [
      applyChatTabs,
      chatTabGroupsRef,
      dockTab,
      getPanes,
      moveToolTab,
      panesRef,
      reconciliationQueue,
      transferTab,
    ],
  );

  const startTabDrag = useCallback(
    (source: TabDragSource, event: ReactPointerEvent<HTMLElement>) =>
      beginTabDrag(event.nativeEvent, source, tabDragHandlers),
    [tabDragHandlers],
  );

  const runPaneTabCommand = useCallback(
    (paneId: string, command: WorkspaceCommand) => {
      const tool = toolController.getPanes().find((candidate) => candidate.paneId === paneId);
      const chatGroup = tool ? null : chatTabGroupOf(chatTabGroupsRef.current, paneId);
      if (chatGroup && (command === "nextTab" || command === "previousTab")) {
        applyChatTabs((groups) => stepChatTab(groups, paneId, command === "nextTab" ? 1 : -1));
        return true;
      }
      if (chatGroup && command === "closeTab") {
        closeChatTab(paneId);
        return true;
      }
      switch (command) {
        case "nextTab":
        case "previousTab":
          return tool ? toolController.stepTab(paneId, command === "nextTab" ? 1 : -1) : false;
        case "closeTab": {
          const surface = tool && toolPaneSurface(tool);
          if (tool?.tabs && tool.tabs.length > 1 && surface)
            return toolController.closeTab(paneId, surface.id);
          void workspaceRef.current?.closePane(paneId);
          return true;
        }
        case "reopenTab": {
          const closed = toolController.takeClosedTab();
          if (!closed) return false;
          if (closed.kind === "chat") {
            focusSurfacePane(closed.paneId);
            return true;
          }
          const host = toolController
            .getPanes()
            .find(
              (candidate) =>
                candidate.environmentId === closed.environmentId &&
                candidate.threadId === closed.threadId &&
                candidate.paneId === paneId,
            );
          focusSurfacePane(
            toolController.openSurface(closed, closed.surface, host?.paneId ?? null),
          );
          return true;
        }
        default:
          return false;
      }
    },
    [applyChatTabs, chatTabGroupsRef, closeChatTab, focusSurfacePane, toolController, workspaceRef],
  );

  return {
    chatPane,
    closeChatTab,
    newChatTab,
    tabIntoNeighbour,
    surfaceToggles,
    openTabMenu,
    startTabDrag,
    runPaneTabCommand,
  };
}
