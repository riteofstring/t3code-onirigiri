import type { OnirigiriWorkspaceHandle, OnirigiriShortcutBindings } from "@riteofstring/onirigiri";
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
  if (mode === "group-columns") return { ...shortcuts, movePaneLeft: [], movePaneRight: [] };
  return shortcuts;
}

function groupDirection(mode: WorkspaceLayoutMode, event: KeyboardEvent) {
  if (!event.altKey || !event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const keys = mode === "group-columns" ? columnKeys : rowKeys;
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
  workspace: OnirigiriWorkspaceHandle,
  panes: readonly WorkspacePaneDefinition[],
  columns: boolean,
  delta: number,
) {
  const { cursor } = workspace.getSnapshot();
  const lane = (columns ? cursor.column : cursor.row) + delta;
  const target = panes.find((p) => (columns ? p.slotIndex : p.planeIndex) === lane);
  if (target) return target.laneGroup;
  if (delta > 0 && panes.every((p) => p.laneGroup != null)) return null;
  return undefined;
}

function isChat(pane: WorkspacePaneDefinition) {
  return pane.surfaceKind === "thread" || pane.surfaceKind === "draft";
}

function withinSplit(workspace: OnirigiriWorkspaceHandle, delta: number) {
  const { row, column, split } = workspace.getSnapshot().cursor;
  const owner = workspace
    .getLayout()
    .columns.find((c) => c.planeIndex === row && (c.slotIndex ?? c.index) === column);
  return !!owner?.cells[split + delta];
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
        ? new Map(workspacePanes.map((p) => [p.paneId, p.laneGroup?.name ?? "Ungrouped"]))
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
      return;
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
    if (results.some((result) => result._tag === "Failure"))
      toastManager.add({ type: "error", title: "Could not update conversation groups" });
  });

  const moveStack = useStableCallback((id: string, group: Destination) => {
    const stack = chatTabGroupOf(tabs, id);
    void apply(stack?.tabs.map((tab) => tab.id) ?? [id], group);
  });
  const move = useStableCallback((workspace: OnirigiriWorkspaceHandle, event: KeyboardEvent) => {
    if (!panes) return false;
    const direction = groupDirection(mode, event);
    if (!direction) return false;
    const { focusedPaneId } = workspace.getSnapshot();
    const pane = panes.find((p) => p.paneId === focusedPaneId);
    if (!pane) return false;
    if (!isChat(pane)) return workspace.movePane(direction);
    const delta = directionDelta[direction];
    const columns = mode === "group-columns";
    if (!columns && withinSplit(workspace, delta)) return workspace.movePane(direction);
    const group = destinationGroup(workspace, panes, columns, delta);
    if (group !== undefined) moveStack(pane.paneId, group);
    return true;
  });
  const onDock = useStableCallback((id: string, anchor: string) => {
    const group = panes?.find((p) => p.paneId === anchor)?.laneGroup;
    if (group !== undefined) void apply([id], group);
  });
  return { labels, move, onDock };
}
