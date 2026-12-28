import type { OnirigiriWorkspaceHandle, WorkspaceFocusAnchor } from "@riteofstring/onirigiri";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { useEffect, type RefObject } from "react";

import type { EmptySpot } from "./EmptySpotPanes";
import type { WorkspacePreferences } from "./useWorkspacePreferences";
import { workspaceCommandForKey, type WorkspaceCommand } from "./workspaceCommands";

export const MODAL_OPEN_SELECTOR =
  "dialog[open], [role='dialog'][aria-modal='true'], [role='alertdialog']";

export function isModalDialogOpen(): boolean {
  return document.querySelector(MODAL_OPEN_SELECTOR) !== null;
}

const COMMANDS_WHILE_TYPING: ReadonlySet<WorkspaceCommand> = new Set([
  "newPane",
  "newPaneBelow",
  "newChatTab",
  "nextTab",
  "previousTab",
  "tabIntoLeft",
  "tabIntoRight",
  "pullLeft",
  "pullRight",
  "cycleColumnWidth",
  "toggleCenter",
  "toggleRippleDelete",
]);

export interface UseWorkspaceShortcutsOptions {
  active: boolean;
  workspaceId: string;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  emptySpotCellsRef: RefObject<readonly EmptySpot[]>;
  focusAnchor: WorkspaceFocusAnchor;
  rippleDelete: boolean;
  move: (workspace: OnirigiriWorkspaceHandle, event: KeyboardEvent) => boolean;
  addPaneBeside: (paneId: string | null) => void;
  addPaneBelow: (paneId: string | null) => void;
  addPaneAt: (spot: EmptySpot) => void;
  pullFocusedPane: (direction: "left" | "right") => void;
  cycleFocusedColumnWidth: () => void;
  changePreferences: (patch: Partial<WorkspacePreferences>) => void;
  changeFocusMode: (anchor: WorkspaceFocusAnchor) => void;
  chatPane: (paneId: string) => unknown;
  newChatTab: (paneId: string) => unknown;
  tabIntoNeighbour: (direction: "left" | "right") => boolean;
  runPaneTabCommand: (paneId: string, command: WorkspaceCommand) => boolean;
}

export function useWorkspaceShortcuts({
  active,
  workspaceId,
  workspaceRef,
  emptySpotCellsRef,
  focusAnchor,
  rippleDelete,
  move,
  addPaneBeside,
  addPaneBelow,
  addPaneAt,
  pullFocusedPane,
  cycleFocusedColumnWidth,
  changePreferences,
  changeFocusMode,
  chatPane,
  newChatTab,
  tabIntoNeighbour,
  runPaneTabCommand,
}: UseWorkspaceShortcutsOptions) {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const command = workspaceCommandForKey(event);
      if (!command && !(event.ctrlKey && event.altKey)) return;
      if (isModalDialogOpen()) return;
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select") !== null);
      if (!command) {
        if (editing && !event.code.startsWith("Arrow")) return;
        if (workspaceRef.current && move(workspaceRef.current, event)) event.preventDefault();
        return;
      }
      if (editing && !COMMANDS_WHILE_TYPING.has(command)) return;
      const focused =
        (target instanceof Element
          ? target.closest<HTMLElement>(
              `[data-onirigiri-workspace-id="${workspaceId}"] [data-onirigiri-slot="pane"]`,
            )?.dataset.onirigiriPaneId
          : undefined) ??
        workspaceRef.current?.getSnapshot().focusedPaneId ??
        null;
      switch (command) {
        case "newPane":
          addPaneBeside(focused);
          break;
        case "newPaneBelow":
          addPaneBelow(focused);
          break;
        case "pullLeft":
        case "pullRight":
          pullFocusedPane(command === "pullLeft" ? "left" : "right");
          break;
        case "cycleColumnWidth":
          cycleFocusedColumnWidth();
          break;
        case "toggleRippleDelete": {
          const next = !rippleDelete;
          changePreferences({ rippleDelete: next });
          toastManager.add({
            type: "info",
            title: next ? "Ripple delete on" : "Ripple delete off",
          });
          break;
        }
        case "toggleCenter":
          changeFocusMode(focusAnchor === "center" ? "start" : "center");
          break;
        case "newChatTab":
          if (!focused || !chatPane(focused)) return;
          void newChatTab(focused);
          break;
        case "tabIntoLeft":
        case "tabIntoRight":
          if (!tabIntoNeighbour(command === "tabIntoLeft" ? "left" : "right")) return;
          break;
        default:
          if (!focused || !runPaneTabCommand(focused, command)) return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    active,
    addPaneBeside,
    addPaneBelow,
    changeFocusMode,
    changePreferences,
    chatPane,
    cycleFocusedColumnWidth,
    focusAnchor,
    move,
    newChatTab,
    pullFocusedPane,
    rippleDelete,
    runPaneTabCommand,
    tabIntoNeighbour,
    workspaceId,
    workspaceRef,
  ]);

  useEffect(() => {
    if (!active) return;
    const confirmCell = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented || event.isComposing) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "button, a, input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']",
        )
      )
        return;
      const workspace = workspaceRef.current;
      if (!workspace) return;
      const { cursor, focusedPaneId, presentationMode } = workspace.getSnapshot();
      if (presentationMode === "overview") {
        event.preventDefault();
        if (focusedPaneId) workspace.focusPane(focusedPaneId, { exitOverview: true });
        else workspace.toggleOverview();
        return;
      }
      if (focusedPaneId) return;
      const occupied = workspace
        .getLayout()
        .columns.some(
          (column) =>
            column.planeIndex === cursor.row &&
            (column.slotIndex ?? column.index) === cursor.column,
        );
      if (occupied) return;
      event.preventDefault();
      addPaneAt(
        emptySpotCellsRef.current.find((cell) => cell.key === `${cursor.row}|${cursor.column}`) ?? {
          key: `${cursor.row}|${cursor.column}`,
          ownerPaneId: null,
          placement: { plane: cursor.row, slot: cursor.column, heightPx: null },
          left: 0,
          top: 0,
          width: 0,
          height: 0,
        },
      );
    };
    window.addEventListener("keydown", confirmCell);
    return () => window.removeEventListener("keydown", confirmCell);
  }, [active, addPaneAt, emptySpotCellsRef, workspaceRef]);
}
