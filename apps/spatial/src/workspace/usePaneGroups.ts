import type {
  OnirigiriWorkspaceHandle,
  OnirigiriShortcutBindings,
  WorkspaceSplitNode,
} from "@riteofstring/onirigiri";
import type { ThreadGroup } from "@t3tools/contracts";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useComposerDraftStore } from "@t3tools/web/src/composerDraftStore";
import {
  readEnvironmentThreadGroupsEnabled,
  readThreadShells,
} from "@t3tools/web/src/state/entities";
import { threadEnvironment } from "@t3tools/web/src/state/threads";
import { useOrchestrationCommand } from "@t3tools/web/src/state/use-orchestration-command";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { useStableCallback } from "@t3tools/web/src/hooks/useStableCallback";
import { useMemo } from "react";
import { isGroupGrid, usesSidebarGroups } from "./workspaceLayout";
import { chatTabGroupOf, type ChatTabGroups } from "./chatTabs";
import {
  threadPaneId,
  type WorkspaceDraft,
  type WorkspaceLayoutMode,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";

type Destination = ThreadGroup | null;

export function groupShortcuts(mode: WorkspaceLayoutMode, shortcuts: OnirigiriShortcutBindings) {
  if (mode === "group-rows") return { ...shortcuts, movePaneUp: [], movePaneDown: [] };
  if (mode === "group-columns" || mode === "group-strip")
    return { ...shortcuts, movePaneLeft: [], movePaneRight: [] };
  return shortcuts;
}

function groupDirection(mode: WorkspaceLayoutMode, event: KeyboardEvent) {
  if (!event.altKey || !event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const keys = mode === "group-columns" || mode === "group-strip" ? columnKeys : rowKeys;
  return keys[event.code] ?? null;
}

const directionDelta = { left: -1, up: -1, right: 1, down: 1 };
const rowKeys: Record<string, "up" | "down"> = {
  ArrowUp: "up",
  KeyK: "up",
  ArrowDown: "down",
  KeyJ: "down",
};
const columnKeys: Record<string, "left" | "right"> = {
  ArrowLeft: "left",
  KeyH: "left",
  ArrowRight: "right",
  KeyL: "right",
};

function destinationGroup(
  pane: WorkspacePaneDefinition,
  panes: readonly WorkspacePaneDefinition[],
  columns: boolean,
  delta: number,
) {
  const lane = ((columns ? pane.slotIndex : pane.planeIndex) ?? 0) + delta;
  const target = panes.find((p) => (columns ? p.slotIndex : p.planeIndex) === lane);
  if (target) return target.laneGroup;
  if (delta > 0 && panes.every((p) => p.laneGroup != null)) return null;
  return undefined;
}

function isChat(pane: WorkspacePaneDefinition) {
  return pane.surfaceKind === "thread" || pane.surfaceKind === "draft";
}

function splitTreeContains(node: WorkspaceSplitNode, paneId: string): boolean {
  return node.kind === "pane"
    ? node.paneId === paneId
    : node.children.some((child) => splitTreeContains(child, paneId));
}

function hasSplitTreeNeighbor(
  node: WorkspaceSplitNode,
  paneId: string,
  direction: "left" | "right" | "up" | "down",
): boolean {
  if (node.kind === "pane") return false;
  const index = node.children.findIndex((child) => splitTreeContains(child, paneId));
  if (index === -1) return false;
  if (hasSplitTreeNeighbor(node.children[index]!, paneId, direction)) return true;
  const axis = direction === "left" || direction === "right" ? "horizontal" : "vertical";
  if (node.axis !== axis) return false;
  const delta = directionDelta[direction];
  return index + delta >= 0 && index + delta < node.children.length;
}

function withinSplit(
  workspace: OnirigiriWorkspaceHandle,
  direction: "left" | "right" | "up" | "down",
) {
  const { focusedPaneId, cursor } = workspace.getSnapshot();
  const { row, column, split } = cursor;
  const owner = workspace
    .getLayout()
    .columns.find((c) => c.planeIndex === row && (c.slotIndex ?? c.index) === column);
  if (!owner || owner.cells.length < 2) return false;
  if (owner.splitTree && focusedPaneId) {
    return hasSplitTreeNeighbor(owner.splitTree, focusedPaneId, direction);
  }
  const delta = directionDelta[direction];
  if (owner.splitAxis === "horizontal") {
    return (direction === "left" || direction === "right") && !!owner.cells[split + delta];
  }
  return (direction === "up" || direction === "down") && !!owner.cells[split + delta];
}

function moveDraft(draft: WorkspaceDraft, group: Destination) {
  const store = useComposerDraftStore.getState();
  const current = store.getDraftThread(draft.draftId);
  if (!current || current.promotedTo || current.group?.id === group?.id) return;
  store.setLogicalProjectDraftThreadId(
    current.logicalProjectKey,
    scopeProjectRef(current.environmentId, current.projectId),
    draft.draftId,
    { group, keepPrevious: true },
  );
}

export function usePaneGroups(
  mode: WorkspaceLayoutMode,
  workspacePanes: readonly WorkspacePaneDefinition[] | null,
  drafts: readonly WorkspaceDraft[],
  tabs: ChatTabGroups,
) {
  const panes = isGroupGrid(mode) ? workspacePanes : null;
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });

  const labels = useMemo(
    () =>
      usesSidebarGroups(mode) && workspacePanes
        ? new Map(workspacePanes.map((p) => [p.paneId, p.laneGroup ?? null]))
        : null,
    [mode, workspacePanes],
  );
  const apply = useStableCallback(async (ids: readonly string[], group: Destination) => {
    const moved = new Set(ids);
    const threads = readThreadShells().filter(
      (t) => moved.has(threadPaneId(t.environmentId, t.id)) && t.group?.id !== group?.id,
    );
    if (threads.some((thread) => !readEnvironmentThreadGroupsEnabled(thread.environmentId))) {
      toastManager.add({
        type: "error",
        title: "Enable Thread groups in Settings → Labs to move this pane.",
      });
      return false;
    }
    for (const draft of drafts)
      if (moved.has(threadPaneId(draft.environmentId, draft.threadId))) moveDraft(draft, group);
    const results = await Promise.all(
      threads.map((thread) =>
        setGroup({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, group, expectedGroup: thread.group ?? null },
        }),
      ),
    );
    const failed = threads.filter((_, index) => results[index]?._tag === "Failure");
    if (failed.length) {
      toastManager.add({
        type: "error",
        title: "Could not move " + failed.map((thread) => thread.title || thread.id).join(", "),
        description: "These chats kept their sidebar groups. You can move them from the sidebar.",
      });
      return false;
    }
    return true;
  });

  const moveStack = useStableCallback((id: string, group: Destination) => {
    const stack = chatTabGroupOf(tabs, id);
    void apply(stack?.tabs.map((tab) => tab.id) ?? [id], group);
  });
  const move = useStableCallback((workspace: OnirigiriWorkspaceHandle, event: KeyboardEvent) => {
    const direction = groupDirection(mode, event);
    if (!direction) return false;
    if (mode === "group-strip") {
      toastManager.add({
        type: "info",
        title: "Strip follows sidebar order. Choose Freeform to reorder panes.",
      });
      return true;
    }
    if (!panes) return false;
    const { focusedPaneId } = workspace.getSnapshot();
    const pane = panes.find((p) => p.paneId === focusedPaneId);
    if (!pane) return false;
    const delta = directionDelta[direction];
    const columns = mode === "group-columns";
    if (withinSplit(workspace, direction)) return workspace.movePane(direction);
    if (!isChat(pane)) {
      toastManager.add({ type: "info", title: "Only chats can move between sidebar groups." });
      return true;
    }
    const group = destinationGroup(pane, panes, columns, delta);
    if (group !== undefined) moveStack(pane.paneId, group);
    return true;
  });
  const onDock = useStableCallback((id: string, anchor: string, remainingHost?: string) => {
    if (!panes) return;
    let group = panes.find((p) => p.paneId === anchor)?.laneGroup;
    if (remainingHost) {
      const owner =
        drafts.find((d) => threadPaneId(d.environmentId, d.threadId) === remainingHost) ??
        readThreadShells().find((t) => threadPaneId(t.environmentId, t.id) === remainingHost);
      if (owner) group = owner.group ?? null;
    }
    if (group === undefined) return;
    return { destination: group?.id ?? null, result: apply([id], group) };
  });
  return { labels, move, onDock };
}
