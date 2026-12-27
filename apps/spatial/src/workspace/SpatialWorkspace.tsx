import {
  OnirigiriWorkspace,
  createWorkspaceScene,
  defaultOnirigiriShortcuts,
  getOnirigiriShortcutBindings,
  type OnirigiriLayout,
  type OnirigiriShortcutAction,
  type OnirigiriShortcutBinding,
  type OnirigiriShortcutBindings,
  type OnirigiriWorkspaceProps,
  serializeWorkspaceLayout,
  type OnirigiriPaneRenderState,
  type OnirigiriWorkspaceHandle,
  type WorkspaceFocusedPaneFrame,
  type WorkspacePane,
} from "@riteofstring/onirigiri";
import "@riteofstring/onirigiri/styles.css";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";

import { terminalEnvironment } from "@t3tools/web/src/state/terminal";
import {
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { useWorkspaceFocusedThreadStore } from "@t3tools/web/src/workspaceFocusedThreadStore";
import { closeTerminalSurface } from "@t3tools/web/src/rightPanelStore";
import { previewEnvironment } from "@t3tools/web/src/state/preview";
import { readThreadPreviewState } from "@t3tools/web/src/previewStateStore";
import { closePreviewSession } from "@t3tools/web/src/components/preview/closePreviewSession";
import { agentControlledBrowserCloseConfirmation } from "@t3tools/web/src/components/ChatView.logic";
import { LinkPullRequestDialogHost } from "@t3tools/web/src/components/pullRequest/LinkPullRequestDialog";
import { readLocalApi } from "@t3tools/web/src/localApi";
import { contextMenuSourceOf } from "@t3tools/web/src/contextMenuSource";
import { mSource, msg } from "gt-react";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { writeTextToClipboard } from "@t3tools/web/src/hooks/useCopyToClipboard";
import { confirmTerminalClose } from "@t3tools/web/src/lib/terminalCloseConfirm";
import {
  BrowserSurfaceProjectionContext,
  type BrowserSurfaceProjectionPolicy,
} from "@t3tools/web/src/browser/browserSurfaceProjection";
import { useAtomCommand } from "@t3tools/web/src/state/use-atom-command";
import type { ThreadRouteTarget } from "@t3tools/web/src/threadRoutes";
import { useComposerDraftStore, type DraftId } from "@t3tools/web/src/composerDraftStore";
import { openCommandPalette } from "@t3tools/web/src/commandPaletteBus";
import { useNewThreadHandler } from "@t3tools/web/src/hooks/useHandleNewThread";
import { useScratchProject } from "@t3tools/web/src/hooks/useScratchProject";
import { useThreadActions } from "@t3tools/web/src/hooks/useThreadActions";
import { usePrimaryEnvironmentId } from "@t3tools/web/src/state/environments";
import { serverEnvironment } from "@t3tools/web/src/state/server";
import {
  readProjects,
  readThreadShell,
  readThreadShells,
  useVisibleThreadShells,
} from "@t3tools/web/src/state/entities";

import { ToolPaneView } from "./ToolPaneView";
import { SpatialSurfaceHost } from "./SpatialSurfaceHost";
import { useSpatialController } from "./SpatialSurfaceProvider";
import { WorkspaceTooltips, WorkspaceControlButton } from "./WorkspaceTooltips";
import { WorkspaceToolbar } from "./WorkspaceToolbar";
import { WorkspaceShortcutsOverlay } from "./WorkspaceShortcutsOverlay";
import {
  overviewZoomChoices,
  panePicturesEnabled,
  useFocusAnchorPreference,
  useLayoutModePreference,
  useMinimapPlacement,
  MIN_COLUMN_WIDTH,
  useWorkspacePreferences,
  type WorkspacePreferences,
} from "./useWorkspacePreferences";
import {
  isGroupGrid,
  isStripMode,
  usesSidebarGroups,
  readPaneLayout,
  createPaneLayoutPersistence,
  reconcilePaneLayout,
  rippleRemovedSlots,
  threadLayoutPositions,
  placePane,
  placePaneInSplit,
  splitPlacementOf,
  pullPane,
  cycleColumnWidth,
  fitRows,
  dockPane,
  replacePane,
  restoreChatTabSlots,
  type DockSide,
  type PanePlacement,
  type RemovedColumnSlot,
  type SplitPlacement,
} from "./workspaceLayout";
import { workspaceCommandForKey, type WorkspaceCommand } from "./workspaceCommands";
import { groupShortcuts, usePaneGroups } from "./usePaneGroups";
import { useChatTabs } from "./useChatTabs";
import {
  beginTabDrag,
  splitAvailability,
  type TabDragHandlers,
  type TabDragSource,
} from "./tabDrag";
import { TabDragOverlay } from "./TabDragOverlay";
import { ChatTabBar } from "./ChatTabBar";
import { tabMenuItems, type TabMenuSource } from "./tabMenu";
import {
  chatTabGroupOf,
  detachChat,
  joinChat,
  moveChatTab,
  pruneChatTabs,
  selectChatTab,
  stepChatTab,
} from "./chatTabs";
import { PaneLifecycleContext, createPaneLifecycleStore } from "./paneLifecycle";
import { setLiveCameraMoving } from "./liveMountQueue";
import { SavedPanePicture } from "./SavedPanePicture";
import { spatialBrowserOccluders } from "./spatialBrowserOccluders";
import { ThreadCard } from "./ThreadCard";
import { SpatialWorkspaceActiveContext, ThreadPane } from "./ThreadPane";
import { canTakeTab, toolPaneSurface, toolPaneSurfaces, type ToolPane } from "./useToolPanes";
import { beginFullScreenGrow, FullScreenBorder, useFullScreenBorder } from "./FullScreenBorder";
import { deferOtherPanes, releaseDeferredPanes } from "./deferredPanes";
import { PictureStatusPanel, pictureStatusRequested } from "./PictureStatusPanel";
import { beginMaximizeReveal } from "./maximizeReveal";
import { useFullScreenTransition } from "./useFullScreenTransition";
import { PaneSnapshotContext, useSavedPanePictures } from "./useSavedPanePictures";
import {
  draftPaneId,
  threadPaneId,
  toolSurfaceTitle,
  useWorkspacePanes,
  type ThreadPaneData,
  type WorkspaceDraft,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";
import { DraftPane } from "./DraftPane";
import { GroupLabels } from "./GroupLabels";
import { watchMinimapComposer } from "./minimapComposer";
import { PaneStatuses } from "./MinimapStatuses";
import { EmptySpotGrid, type EmptySpot } from "./EmptySpotPanes";

import { installComposerNavigation } from "./composerNavigation";

const WORKSPACE_CHROME = { WorkspaceControlButton };
const WORKSPACE_ID = "onirigiri-t3";
const COMPACT_STAGE_WIDTH = 640;
const LAYOUT_SETTLE_MS = 150;
const GROUP_DOCK_TIMEOUT_MS = 15_000;
const OVERVIEW_CAMERA_MOTION = {
  overview: {
    durationMs: 210,
    easing: (progress: number) => 1 - (1 - progress) ** 3,
  },
} as const;
const SNAP_CAMERA = { ...OVERVIEW_CAMERA_MOTION, navigation: { durationMs: 0 } } as const;
const FADE_FOCUS_HIGHLIGHT = { style: "fade" } as const;
const WORKSPACE_CAMERA_MODES = { normal: "focus", overview: "follow" } as const;

function stripGroups(mode: string, panes: readonly WorkspacePaneDefinition[]) {
  return mode === "group-strip"
    ? new Map(panes.map((pane) => [pane.paneId, pane.laneGroup?.id ?? null]))
    : undefined;
}

function whileEditing(key: string) {
  return { altKey: true, ctrlKey: true, key, metaKey: false, shiftKey: false, whileEditing: true };
}
function optionWhileEditing(key: string) {
  return { altKey: true, ctrlKey: false, key, metaKey: false, shiftKey: false, whileEditing: true };
}
function shiftOption(key: string) {
  return { altKey: true, ctrlKey: false, key, metaKey: false, shiftKey: true, whileEditing: false };
}
const NAVIGATION = new Set([
  "focusDown",
  "focusFirstColumn",
  "focusLastColumn",
  "focusLeft",
  "focusRight",
  "focusUp",
  "movePaneDown",
  "movePaneLeft",
  "movePaneRight",
  "movePaneUp",
  "returnHome",
  "toggleOverview",
]);
const editingArrows = (bindings: readonly OnirigiriShortcutBinding[]) =>
  bindings.map((binding) => ({ ...binding, whileEditing: binding.key.startsWith("Arrow") }));
const SHORTCUTS: OnirigiriShortcutBindings = {
  ...Object.fromEntries(
    Object.keys(defaultOnirigiriShortcuts)
      .filter((action) => !NAVIGATION.has(action))
      .map((action) => [action, []]),
  ),
  focusDown: [...defaultOnirigiriShortcuts.focusDown, shiftOption("ArrowDown")],
  movePaneDown: editingArrows(defaultOnirigiriShortcuts.movePaneDown),
  focusLeft: [...defaultOnirigiriShortcuts.focusLeft, shiftOption("ArrowLeft")],
  movePaneLeft: editingArrows(defaultOnirigiriShortcuts.movePaneLeft),
  focusRight: [...defaultOnirigiriShortcuts.focusRight, shiftOption("ArrowRight")],
  movePaneRight: editingArrows(defaultOnirigiriShortcuts.movePaneRight),
  focusUp: [...defaultOnirigiriShortcuts.focusUp, shiftOption("ArrowUp")],
  movePaneUp: editingArrows(defaultOnirigiriShortcuts.movePaneUp),
  toggleOverview: [optionWhileEditing("o"), whileEditing("o")],
};
const BROWSER_SHORTCUTS = (
  Object.keys(defaultOnirigiriShortcuts) as OnirigiriShortcutAction[]
).flatMap((action) =>
  getOnirigiriShortcutBindings(action, SHORTCUTS).map((binding) =>
    action.startsWith("focus") && binding.shiftKey ? { ...binding, whileEditing: true } : binding,
  ),
);
const ROUTE_SETTLE_MS = 450;
const COMMANDS_WHILE_TYPING: ReadonlySet<WorkspaceCommand> = new Set([
  "newPane",
  "newPaneBelow",
  "newChatTab",
  "nextTab",
  "previousTab",
  "toggleRippleDelete",
]);

function paneRowHeights(layout: OnirigiriLayout): Map<string, number | null> {
  const map = new Map<string, number | null>();
  for (const column of layout.columns)
    for (const cell of column.cells) if (cell.paneId) map.set(cell.paneId, cell.heightPx ?? null);
  return map;
}

function isSettledThreadPane(paneId: string) {
  return readThreadShells().some(
    (candidate) =>
      candidate.settledOverride === "settled" &&
      threadPaneId(candidate.environmentId, candidate.id) === paneId,
  );
}

function withoutPane(paneIds: ReadonlySet<string>, paneId: string) {
  if (!paneIds.has(paneId)) return paneIds;
  const next = new Set(paneIds);
  next.delete(paneId);
  return next;
}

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

export function SpatialWorkspace({
  target,
  active,
}: {
  target: ThreadRouteTarget | null;
  active: boolean;
}) {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const threadGroupsEnabled = useAtomValue(
    serverEnvironment.threadGroupsEnabledAtom((primaryEnvironmentId ?? "") as EnvironmentId),
  );
  const layout = useLayoutModePreference(threadGroupsEnabled);
  return (
    <SpatialWorkspaceView key={layout.layoutMode} target={target} active={active} layout={layout} />
  );
}

function SpatialWorkspaceView({
  target,
  active,
  layout: layoutSettings,
}: {
  target: ThreadRouteTarget | null;
  active: boolean;
  layout: ReturnType<typeof useLayoutModePreference>;
}) {
  const layoutMode = layoutSettings.layoutMode;
  const [alwaysLive] = useState(() => !panePicturesEnabled());
  const router = useRouter();
  const { controller: toolController, bindWorkspace } = useSpatialController();
  const {
    toolPanes,
    addEmpty,
    getPanes,
    remove,
    getHiddenPanes,
    hidePanes,
    restorePanes,
    recordUserAction,
    rememberClosedChat,
    closeTab: closeToolTab,
    selectTab: selectToolTab,
    moveTab: moveToolTab,
    transferTab,
    subscribe: subscribeToolPanes,
  } = toolController;
  const closingToolPanesRef = useRef(new Set<string>());
  const [closingToolPanes, setClosingToolPanes] = useState<ReadonlySet<string>>(() => new Set());
  const isPaneClosing = useCallback(
    (paneId: string) => closingToolPanesRef.current.has(paneId),
    [],
  );
  const [dismissedPaneIds, setDismissedPaneIds] = useState<ReadonlySet<string>>(() => new Set());
  const [openedSettledPaneIds, setOpenedSettledPaneIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { settleThread } = useThreadActions();
  const settleThreadRef = useRef(settleThread);
  useEffect(() => {
    settleThreadRef.current = settleThread;
  }, [settleThread]);
  const chatTabs = useChatTabs();
  const {
    parked: parkedChatPaneIds,
    apply: applyChatTabs,
    takeSwaps: takeChatSwaps,
    dropSwapsTo: dropChatSwapsTo,
  } = chatTabs;
  const [draftIds, setDraftIds] = useState<readonly DraftId[]>([]);
  const targetDraftId = target?.kind === "draft" ? target.draftId : null;
  if (targetDraftId !== null && !draftIds.includes(targetDraftId))
    setDraftIds([...draftIds, targetDraftId]);
  const draftKey = useComposerDraftStore((store) =>
    JSON.stringify(
      draftIds.flatMap((draftId) => {
        const draft = store.getDraftThread(draftId);
        return draft
          ? [
              {
                draftId,
                group: draft.group,
                environmentId: draft.environmentId,
                projectId: draft.projectId,
                threadId: draft.promotedTo?.threadId ?? draft.threadId,
                promoted: Boolean(draft.promotedTo),
              },
            ]
          : [];
      }),
    ),
  );
  const threadShells = useVisibleThreadShells();
  const [heldDraftPaneIds, setHeldDraftPaneIds] = useState<ReadonlySet<string>>(() => new Set());
  const shownThreadKey = threadShells
    .map((thread) => threadPaneId(thread.environmentId, thread.id))
    .join("\n");
  const { drafts, sentDraftPaneIds, sentHeldDraftPaneIds } = useMemo(() => {
    const shown = new Set(shownThreadKey.split("\n"));
    const sent = new Set<string>();
    const sentHeld = new Set<string>();
    const open = (JSON.parse(draftKey) as (WorkspaceDraft & { promoted: boolean })[]).flatMap(
      ({ promoted, ...draft }) => {
        const promotedId = threadPaneId(draft.environmentId, draft.threadId);
        if (dismissedPaneIds.has(draftPaneId(draft))) return [];
        if (promoted && shown.has(promotedId)) {
          if (heldDraftPaneIds.has(promotedId)) {
            sentHeld.add(promotedId);
            return [draft];
          }
          sent.add(promotedId);
          return [];
        }
        return [draft];
      },
    );
    return { drafts: open, sentDraftPaneIds: sent, sentHeldDraftPaneIds: sentHeld };
  }, [dismissedPaneIds, draftKey, heldDraftPaneIds, shownThreadKey]);
  const unsentDraftPaneIds = (JSON.parse(draftKey) as (WorkspaceDraft & { promoted: boolean })[])
    .filter((draft) => !draft.promoted)
    .map((draft) => draftPaneId(draft));
  if (!unsentDraftPaneIds.every((paneId) => heldDraftPaneIds.has(paneId)))
    setHeldDraftPaneIds(new Set([...heldDraftPaneIds, ...unsentDraftPaneIds]));
  const releaseHeldDraft = useCallback(
    (paneId: string) => setHeldDraftPaneIds((current) => withoutPane(current, paneId)),
    [],
  );
  const settledPaneKey = threadShells
    .filter((thread) => thread.settledOverride === "settled")
    .map((thread) => threadPaneId(thread.environmentId, thread.id))
    .join("\n");
  const prevSettledPaneIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const next = new Set(settledPaneKey ? settledPaneKey.split("\n") : []);
    const unsettled: string[] = [];
    for (const paneId of prevSettledPaneIdsRef.current) {
      if (!next.has(paneId)) unsettled.push(paneId);
    }
    prevSettledPaneIdsRef.current = next;
    if (unsettled.length === 0) return;
    // oxlint-disable-next-line react/set-state-in-effect -- Restores panes when a settled thread is unsettled or undone.
    setDismissedPaneIds((current) => {
      let updated = current;
      for (const paneId of unsettled) updated = withoutPane(updated, paneId);
      return updated;
    });
    setOpenedSettledPaneIds((current) => {
      let updated = current;
      for (const paneId of unsettled) updated = withoutPane(updated, paneId);
      return updated;
    });
  }, [settledPaneKey]);
  const panes = useWorkspacePanes(
    layoutMode,
    toolPanes,
    dismissedPaneIds,
    drafts,
    chatTabs.groups,
    openedSettledPaneIds,
  );
  const { move, onDock, labels } = usePaneGroups(layoutMode, panes, drafts, chatTabs.groups);
  const shortcuts = useMemo(() => groupShortcuts(layoutMode, SHORTCUTS), [layoutMode]);
  const draftIdByPaneIdRef = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    draftIdByPaneIdRef.current = new Map(
      drafts.map((draft) => [draftPaneId(draft), draft.draftId]),
    );
  }, [drafts]);
  const [initialPanes, setInitialPanes] = useState(panes);
  if (initialPanes === null && panes !== null) setInitialPanes(panes);
  const [preferences, updatePreferences] = useWorkspacePreferences();
  const [minimapPlacement, setMinimapPlacement] = useMinimapPlacement();
  const paneDefaults = useMemo(
    () => ({ height: preferences.rowHeight, width: preferences.columnWidth }),
    [preferences.rowHeight, preferences.columnWidth],
  );
  const gridAxes = isStripMode(layoutMode) ? "horizontal" : "spatial";
  const [savedLayout] = useState(() => readPaneLayout(layoutMode));
  const [initialTabs] = useState(chatTabs.groups);
  const initialLayout = useMemo(() => {
    if (!initialPanes) return null;
    const fresh = createWorkspaceScene({
      id: WORKSPACE_ID,
      panes: initialPanes,
      paneDefaults,
      gridAxes,
    });
    const layout = serializeWorkspaceLayout(fresh.scene, fresh.cursor);
    return savedLayout
      ? reconcilePaneLayout(
          layout,
          restoreChatTabSlots(savedLayout, initialTabs, layout),
          undefined,
          0,
          layoutMode,
          stripGroups(layoutMode, initialPanes),
        )
      : layout;
  }, [gridAxes, initialPanes, initialTabs, layoutMode, paneDefaults, savedLayout]);
  const workspaceRef = useRef<OnirigiriWorkspaceHandle>(null);
  useEffect(() => {
    if (!active) return;
    return installComposerNavigation({
      enabled: (editor) =>
        editor.closest('[data-onirigiri-workspace-id="onirigiri-t3"]') !== null &&
        !editor.closest("[inert]") &&
        editor.closest<HTMLElement>('[data-onirigiri-slot="pane"]')?.dataset.onirigiriPaneId !==
          undefined &&
        !document.querySelector("dialog[open], [role='dialog'][aria-modal='true']"),
      navigate: (direction) => {
        const workspace = workspaceRef.current;
        if (!workspace) return;
        const activeElement = document.activeElement;
        const typingIn = activeElement?.closest<HTMLElement>('[data-onirigiri-slot="pane"]')
          ?.dataset.onirigiriPaneId;
        workspace.focus(direction);
        if (
          activeElement instanceof HTMLElement &&
          typingIn &&
          workspace.getSnapshot().focusedPaneId !== typingIn
        ) {
          activeElement.blur();
        }
      },
    });
  }, [active]);
  const changePreferences = useCallback(
    (change: Partial<WorkspacePreferences>) => {
      const workspace = workspaceRef.current;
      if (workspace && (change.columnWidth !== undefined || change.rowHeight !== undefined)) {
        const layout = workspace.getLayout();
        const clearWidths =
          change.columnWidth !== undefined && layout.columns.some((column) => column.widthOverride);
        const clearHeights =
          change.rowHeight !== undefined &&
          layout.columns.some((column) => column.cells.some((cell) => cell.heightPx !== undefined));
        if (clearWidths || clearHeights) {
          workspace.restoreLayout(
            {
              ...layout,
              columns: layout.columns.map((column) => {
                const { widthOverride: _w, ...rest } = column;
                const base = clearWidths ? rest : column;
                return clearHeights
                  ? {
                      ...base,
                      cells: base.cells.map(({ heightPx: _h, ...cell }) => cell),
                    }
                  : base;
              }),
            },
            { keepPresentation: true },
          );
        }
      }
      updatePreferences(change);
    },
    [updatePreferences],
  );
  const overviewCardWidth = overviewZoomChoices.find(
    (choice) => choice.value === preferences.overviewZoom,
  )?.width;
  const [workspacePadding, setWorkspacePadding] = useState(0);
  const [paneGap, setPaneGap] = useState(0);
  const [maximizedPaneId, setMaximizedPaneId] = useState<string | null>(null);
  const [overview, setOverview] = useState(false);
  const showMinimap = overview ? preferences.overviewMinimap : preferences.showMinimap;
  const onPresentationModeChange = useCallback(
    (mode: string) => setOverview(mode === "overview"),
    [],
  );
  const syncMaximized = useCallback(() => {
    setMaximizedPaneId(workspaceRef.current?.getSnapshot().maximizedPaneId ?? null);
  }, []);
  const [controlsContainer, setControlsContainer] = useState<HTMLDivElement | null>(null);
  const getLayout = useCallback(() => workspaceRef.current?.getLayout() ?? null, []);
  const getScene = useCallback(() => workspaceRef.current?.getScene() ?? null, []);
  const [lifecycle, setLifecycle] = useState<ReturnType<typeof createPaneLifecycleStore> | null>(
    null,
  );
  const [lifecycleSeed, setLifecycleSeed] = useState<Parameters<
    typeof createPaneLifecycleStore
  > | null>(null);
  const onSnapshotFailure = useCallback(
    (paneId: string, startedAt: number) => lifecycle?.pictureFailed(paneId, startedAt),
    [lifecycle],
  );
  const pictureMount = useCallback(
    (paneId: string) => (lifecycle ? lifecycle.pictureMount(paneId) : "ordinary"),
    [lifecycle],
  );
  const coveredAtRest = useCallback(
    (id: string) => lifecycle?.coveredAtRest(id) ?? false,
    [lifecycle],
  );
  const revealStep = useSyncExternalStore(
    lifecycle?.subscribeMotion ?? (() => () => {}),
    lifecycle?.revealStep ?? (() => 0),
  );
  const focusedAt = useCallback((id: string) => lifecycle?.focusedAt(id) ?? 0, [lifecycle]);
  const holdsLiveInMotion = useCallback(
    (id: string) => lifecycle?.holdsLiveInMotion(id),
    [lifecycle],
  );
  const {
    pictureStatus,
    getPanePresentation,
    onLayoutChange: onPictureLayoutChange,
    displayedPictureFor,
    preparedPictureUrl,
    pictureUrl,
    overviewPreparedPictureUrl,
    overviewPictureUrl,
    hasFreshPicture,
    canBackgroundPicture,
    picturesLoaded,
    paneSnapshots,
    setCaptureActivity,
    setCaptureRestMs,
    setPicturesCovered,
    stageRef,
    stageViewport,
  } = useSavedPanePictures(getScene, onSnapshotFailure, pictureMount, !alwaysLive, {
    holdsLive: holdsLiveInMotion,
    isPresented: lifecycle?.isPresented,
    coveredAtRest,
    revealStep,
    focusedAt,
    useOverviewThumbnails: overview && preferences.overviewZoom !== "auto",
    // oxlint-disable-next-line react/refs -- Snapshot read for overview thumbnail priority; focus changes already re-render this tree.
    focusedPaneId: workspaceRef.current?.getSnapshot().focusedPaneId ?? null,
  });
  const alignment = useFocusAnchorPreference(stageViewport.width);
  const { focusAnchor, changeMode: changeFocusMode } = alignment;
  const previousPlacement = useRef(alignment.focusPlacement);
  useEffect(() => {
    const changed = previousPlacement.current !== alignment.focusPlacement;
    previousPlacement.current = alignment.focusPlacement;
    if (!changed || (alignment.focusCameraX !== "always" && alignment.focusCameraY !== "always"))
      return;
    const workspace = workspaceRef.current;
    const state = workspace?.getSnapshot();
    if (state?.presentationMode === "normal" && state.focusedPaneId) {
      workspace?.focusPane(state.focusedPaneId);
    }
  }, [alignment.focusCameraX, alignment.focusCameraY, alignment.focusPlacement]);
  const readPictureStatus = useCallback(
    () => ({ ...pictureStatus(), ...lifecycle?.status() }),
    [lifecycle, pictureStatus],
  );
  const {
    requested: fullScreenRequested,
    fullScreen,
    phase: fullScreenPhase,
  } = useFullScreenTransition(preferences.maximizeAll, stageViewport.width > COMPACT_STAGE_WIDTH);
  const fullScreenBorderRef = useFullScreenBorder(fullScreenPhase, fullScreen, fullScreenRequested);
  const navigationInFlyout = !preferences.navigationBar && !stageViewport.compact && !fullScreen;
  const animateFullScreen = stageViewport.width > COMPACT_STAGE_WIDTH;
  const growFullScreenBorder = useCallback(
    () => (animateFullScreen ? beginFullScreenGrow(fullScreenBorderRef.current) : () => {}),
    [animateFullScreen, fullScreenBorderRef],
  );
  const changeWorkspacePreferences = useCallback(
    (change: Partial<WorkspacePreferences>) => {
      const grow =
        change.maximizeAll === true && !preferences.maximizeAll ? growFullScreenBorder() : null;
      if (change.maximizeAll === true && !preferences.maximizeAll)
        deferOtherPanes(fullScreenBorderRef.current?.parentElement ?? null);
      changePreferences(change);
      grow?.();
    },
    [changePreferences, fullScreenBorderRef, growFullScreenBorder, preferences.maximizeAll],
  );
  useEffect(() => {
    if (fullScreenPhase !== null) return;
    return releaseDeferredPanes(
      fullScreenBorderRef.current?.parentElement ?? null,
      lifecycle?.isMoving,
    );
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Without the animation the phase never changes, so the switch itself releases the held panes.
  }, [fullScreen, fullScreenBorderRef, fullScreenPhase, lifecycle]);
  const [snapMaximize, setSnapMaximize] = useState(false);
  const frameMaximizedPane = snapMaximize || maximizedPaneId !== null;
  useEffect(() => {
    if (!snapMaximize) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSnapMaximize(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [snapMaximize]);
  const paneViewport = useMemo(() => {
    if (stageViewport.height <= 0) return null;
    return {
      width: Math.max(0, stageViewport.width - workspacePadding * 2),
      height: Math.max(0, stageViewport.height - workspacePadding * 2),
    };
  }, [stageViewport, workspacePadding]);
  const fitting =
    preferences.fitWindow &&
    !fullScreen &&
    !stageViewport.compact &&
    paneViewport !== null &&
    paneViewport.width > 0 &&
    paneViewport.height > 0 &&
    (preferences.fitBreakpoint === 0 || stageViewport.width >= preferences.fitBreakpoint);
  const rows = gridAxes === "horizontal" ? 1 : preferences.fitDown;
  const rowHeight = fitting
    ? Math.max(1, Math.floor((paneViewport.height - paneGap * (rows - 1)) / rows))
    : preferences.rowHeight;
  const columnWidthCap = fitting
    ? Math.max(
        1,
        Math.floor(
          (paneViewport.width - paneGap * (preferences.fitAcross - 1)) / preferences.fitAcross,
        ),
      )
    : preferences.maxColumnWidth || undefined;
  const maxColumnWidth = paneViewport
    ? Math.min(columnWidthCap ?? Infinity, Math.floor(paneViewport.width / 2))
    : null;
  const columnWidth =
    fitting && columnWidthCap
      ? columnWidthCap
      : maxColumnWidth === null
        ? preferences.columnWidth
        : Math.max(MIN_COLUMN_WIDTH, Math.min(preferences.columnWidth, maxColumnWidth));
  const maxRowHeight =
    fitting && typeof rowHeight === "number"
      ? rowHeight
      : gridAxes === "horizontal"
        ? undefined
        : preferences.maxRowHeight || undefined;
  const workspacePaneDefaults = useMemo(
    () => ({
      height: rowHeight,
      width: columnWidth,
      ...(fitting ? { minWidth: columnWidth } : {}),
      ...(fullScreen || columnWidthCap === undefined ? {} : { maxWidth: columnWidthCap }),
      ...(fullScreen || maxRowHeight === undefined ? {} : { maxHeight: maxRowHeight }),
    }),
    [fitting, rowHeight, columnWidth, columnWidthCap, maxRowHeight, fullScreen],
  );
  const rowGap = useCallback(() => workspaceRef.current?.getScene().rowGap ?? 0, []);
  const rowHeightLimit = paneViewport
    ? Math.min(paneViewport.height, maxRowHeight ?? paneViewport.height)
    : null;
  const splitRowHeight =
    rowHeightLimit === null || fullScreen
      ? null
      : rowHeight === "viewport"
        ? rowHeightLimit
        : Math.min(rowHeight, rowHeightLimit);
  const fitSplits = useCallback(
    (layout: OnirigiriLayout) =>
      splitRowHeight === null
        ? layout
        : fitRows(layout, splitRowHeight, rowHeightLimit ?? splitRowHeight, rowGap(), fitting),
    [fitting, rowGap, rowHeightLimit, splitRowHeight],
  );
  const lastLayoutRevisionRef = useRef<number | null>(null);
  const layoutPersistence = useMemo(() => createPaneLayoutPersistence(layoutMode), [layoutMode]);
  useEffect(() => {
    window.addEventListener("pagehide", layoutPersistence.flush);
    return () => {
      window.removeEventListener("pagehide", layoutPersistence.flush);
      layoutPersistence.flush();
    };
  }, [layoutPersistence]);
  const [layoutRevision, setLayoutRevision] = useState(0);
  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const layout = workspace.getLayout();
    const next = fitSplits(layout);
    if (next !== layout) workspace.restoreLayout(next, { keepPresentation: true });
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Every settled layout is checked for splits that a path outside the app left unsized.
  }, [fitSplits, layoutRevision]);
  const layoutSettleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (layoutSettleRef.current !== null) clearTimeout(layoutSettleRef.current);
    },
    [],
  );
  const [focusedRowHeight, setFocusedRowHeight] = useState<number | null>(null);
  const paneRowHeightsRef = useRef(new Map<string, number | null>());
  const syncFocusedRowHeight = useCallback(() => {
    const focusedId = workspaceRef.current?.getSnapshot().focusedPaneId;
    if (!focusedId) {
      setFocusedRowHeight(null);
      return;
    }
    const cached = paneRowHeightsRef.current.get(focusedId);
    if (cached !== undefined) {
      setFocusedRowHeight(cached);
      return;
    }
    const layout = workspaceRef.current?.getLayout();
    if (!layout) {
      setFocusedRowHeight(null);
      return;
    }
    const map = paneRowHeights(layout);
    paneRowHeightsRef.current = map;
    setFocusedRowHeight(map.get(focusedId) ?? null);
  }, []);
  const onLayoutChange = useCallback<NonNullable<OnirigiriWorkspaceProps["onLayoutChange"]>>(
    (layout, metadata) => {
      layoutPersistence.save(layout);
      paneRowHeightsRef.current = paneRowHeights(layout);
      if (lastLayoutRevisionRef.current === metadata.layoutRevision) return;
      lastLayoutRevisionRef.current = metadata.layoutRevision;
      if (layoutSettleRef.current !== null) clearTimeout(layoutSettleRef.current);
      layoutSettleRef.current = setTimeout(() => {
        layoutSettleRef.current = null;
        setLayoutRevision(metadata.layoutRevision);
        syncFocusedRowHeight();
      }, LAYOUT_SETTLE_MS);
      const scene = workspaceRef.current?.getScene();
      setWorkspacePadding(scene?.padding ?? 0);
      setPaneGap(scene?.columnGap ?? 0);
      syncMaximized();
      onPictureLayoutChange();
      lifecycle?.setPanes(threadLayoutPositions(layout));
    },
    [layoutPersistence, lifecycle, onPictureLayoutChange, syncFocusedRowHeight, syncMaximized],
  );

  const focusedPaneIdRef = useRef<string | null>(null);
  const pendingFocusPaneIdRef = useRef<string | null>(null);
  const newTabHostRef = useRef<string | null>(null);
  const pendingDraftOpsRef = useRef(
    new Map<
      string,
      | { kind: "replace"; toolPaneId: string; shouldFocus: boolean }
      | { kind: "place"; placement: PanePlacement; shouldFocus: boolean }
      | { kind: "dock"; anchorPaneId: string; side: DockSide; shouldFocus: boolean }
      | { kind: "split"; anchorPaneId: string; position: "below"; shouldFocus: boolean }
      | { kind: "focus" }
    >(),
  );
  const pendingRippleColumnsRef = useRef(new Map<string, RemovedColumnSlot>());

  const paneData = useMemo(() => {
    const byPaneId = new Map<string, ThreadPaneData>();
    for (const pane of panes ?? []) {
      if (pane.surfaceKind === "draft") continue;
      const data = pane.data as ThreadPaneData;
      byPaneId.set(threadPaneId(data.environmentId, data.threadId), data);
    }
    return byPaneId;
  }, [panes]);
  const panesRef = useRef(panes);
  const activeRef = useRef(active);
  const browserProjection = useMemo<BrowserSurfaceProjectionPolicy>(
    () => ({
      canPresent: (slot) =>
        !slot.closest(
          '[data-onirigiri-slot="pane"][data-visible="false"], [data-onirigiri-slot="pane-content"][data-runtime-state="hidden"], [data-spatial-full-screen-transition]',
        ),
      occluders: spatialBrowserOccluders,
      interactive: (slot) =>
        !slot.closest('[data-onirigiri-shielded="true"], [data-runtime-state="frozen"]'),
      focus: (slot) => {
        for (const type of ["pointerdown", "pointerup"])
          slot.dispatchEvent(
            new PointerEvent(type, { bubbles: true, button: 0, pointerType: "mouse" }),
          );
      },
      keyboard: {
        shortcuts: BROWSER_SHORTCUTS,
        keyDown: (slot, event) => {
          const pane = slot.closest<HTMLElement>("[data-onirigiri-pane-id]");
          if (
            !activeRef.current ||
            !pane ||
            pane.closest("[inert]") ||
            pane.dataset.onirigiriPaneId !== workspaceRef.current?.getSnapshot().focusedPaneId ||
            document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")
          )
            return;
          pane.focus({ preventScroll: true });
          slot.dispatchEvent(event);
        },
      },
    }),
    [],
  );

  const routePaneId =
    target?.kind === "server"
      ? threadPaneId(target.threadRef.environmentId, target.threadRef.threadId)
      : target?.kind === "draft"
        ? (() => {
            const draft = drafts.find((candidate) => candidate.draftId === target.draftId);
            return draft ? draftPaneId(draft) : null;
          })()
        : null;

  if (!alwaysLive && lifecycleSeed === null && initialLayout !== null) {
    setLifecycleSeed([threadLayoutPositions(initialLayout), routePaneId]);
  }

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!panes || !workspace) return;
    const previous = panesRef.current ?? initialPanes;
    if (!previous || previous === panes) {
      panesRef.current = panes;
      return;
    }
    const previousById = new Map(previous.map((pane) => [pane.paneId, pane]));
    const tabHost = newTabHostRef.current;
    const newTab =
      tabHost === null
        ? undefined
        : panes.find((pane) => pane.surfaceKind === "draft" && !previousById.has(pane.paneId));
    if (tabHost !== null && newTab) {
      newTabHostRef.current = null;
      pendingFocusPaneIdRef.current = newTab.paneId;
      applyChatTabs((groups) => joinChat(groups, tabHost, newTab.paneId));
      return;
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
        id: WORKSPACE_ID,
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
        for (const [paneId, slot] of pendingRippleColumnsRef.current) {
          if (livePaneIds.has(paneId)) continue;
          pendingRippleColumnsRef.current.delete(paneId);
          removedSlots.push(slot);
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
            remove(op.toolPaneId);
            if (op.shouldFocus) focusAfterOp = newDraft.paneId;
          } else if (op.kind === "place") {
            pendingPlacementRef.current.set(newDraft.paneId, op.placement);
            if (op.shouldFocus) pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          } else if (op.kind === "dock") {
            pendingDockRef.current.set(newDraft.paneId, {
              anchorPaneId: op.anchorPaneId,
              side: op.side,
            });
            if (op.shouldFocus) pendingFocusPaneIdRef.current = newDraft.paneId;
            handledAll = false;
          } else if (op.kind === "split") {
            pendingSplitRef.current.set(newDraft.paneId, {
              anchorPaneId: op.anchorPaneId,
              position: op.position,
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
        if (split) pendingSplitRef.current.set(to, split);
        else
          pendingPlacementRef.current.set(to, {
            plane: column.planeIndex,
            slot: column.slotIndex ?? column.index,
            heightPx: column.cells.length === 1 ? (column.cells[0]!.heightPx ?? null) : null,
            inserted: true,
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
        if (split) pendingSplitRef.current.set(promoted, split);
        else
          pendingPlacementRef.current.set(promoted, {
            plane: column.planeIndex,
            slot: column.slotIndex ?? column.index,
            heightPx: column.cells.length === 1 ? (column.cells[0]!.heightPx ?? null) : null,
            inserted: false,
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
      for (const [paneId, placement] of pendingPlacementRef.current) {
        if (!panes.some((pane) => pane.paneId === paneId)) continue;
        pendingPlacementRef.current.delete(paneId);
        next = placePane(next, paneId, placement, {
          focusPaneId: focused?.paneId ?? null,
          inserted: placement.inserted ?? (grouped && !previousById.has(paneId)),
        });
      }
      if (preferences.terminalBelow)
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
            anchorPaneId: threadPaneId(tool.environmentId, tool.threadId),
            position: "below",
          });
        }
      for (const [paneId, split] of pendingSplitRef.current) {
        if (!panes.some((pane) => pane.paneId === paneId)) continue;
        pendingSplitRef.current.delete(paneId);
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
    workspacePaneDefaults,
    panes,
    preferences.terminalBelow,
    remove,
    rowGap,
    takeChatSwaps,
  ]);

  useLayoutEffect(() => {
    if (lifecycleSeed === null) return;
    const owned = createPaneLifecycleStore(...lifecycleSeed);
    // oxlint-disable-next-line react/set-state-in-effect -- Publish the effect-owned scheduler so replay and unmount clean up the exact instance.
    setLifecycle(owned);
    return () => owned.dispose();
  }, [lifecycleSeed]);
  useEffect(() => {
    lifecycle?.setOverviewFocus(focusedPaneIdRef.current);
    lifecycle?.setOverview(overview, overview ? null : focusedPaneIdRef.current);
  }, [lifecycle, overview]);
  useEffect(() => {
    lifecycle?.setPictures(hasFreshPicture, {
      loaded: picturesLoaded,
      eligible: canBackgroundPicture,
      covered: (id) => displayedPictureFor(id) !== null,
    });
  }, [hasFreshPicture, lifecycle, picturesLoaded, canBackgroundPicture, displayedPictureFor]);
  useEffect(() => lifecycle?.setKeepNeighbours(fullScreen), [fullScreen, lifecycle]);
  useEffect(
    () => lifecycle?.setKeepRecent(preferences.keepRecentChats),
    [lifecycle, preferences.keepRecentChats],
  );
  useEffect(() => {
    lifecycle?.setPictureRestMs(preferences.pictureDelayMs);
    setCaptureRestMs(preferences.pictureDelayMs);
  }, [lifecycle, preferences.pictureDelayMs, setCaptureRestMs]);
  useEffect(
    () => lifecycle?.setNeighbourLoadMode(preferences.neighbourLoadMode),
    [lifecycle, preferences.neighbourLoadMode],
  );
  const { setOpensAsTabs } = toolController;
  useEffect(() => setOpensAsTabs(preferences.toolTabs), [preferences.toolTabs, setOpensAsTabs]);
  const fullScreenPhaseRef = useRef(fullScreenPhase);
  useEffect(() => {
    fullScreenPhaseRef.current = fullScreenPhase;
    const pictures = !alwaysLive && active && fullScreenPhase === null;
    lifecycle?.setBackgroundPictures(pictures);
    setCaptureActivity(pictures, lifecycle?.isMoving() ?? false);
    setPicturesCovered(overview);
  }, [
    active,
    alwaysLive,
    fullScreenPhase,
    lifecycle,
    overview,
    setCaptureActivity,
    setPicturesCovered,
  ]);

  const requestedRoutesRef = useRef(new Set<string>());
  const pendingNavigationPaneRef = useRef<string | null>(null);
  const routeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRouteRef = useRef<(() => void) | null>(null);
  const clearRouteFollow = useCallback(() => {
    if (routeTimerRef.current !== null) clearTimeout(routeTimerRef.current);
    routeTimerRef.current = null;
    pendingRouteRef.current = null;
  }, []);
  const scheduleRouteFollow = useCallback(
    (follow: () => void) => {
      clearRouteFollow();
      const run = () => {
        clearRouteFollow();
        follow();
      };
      pendingRouteRef.current = run;
      routeTimerRef.current = setTimeout(run, ROUTE_SETTLE_MS);
    },
    [clearRouteFollow],
  );
  const routePaneIdRef = useRef(routePaneId);
  useEffect(() => {
    const coveredChanged = activeRef.current !== active;
    routePaneIdRef.current = routePaneId;
    if (pendingNavigationPaneRef.current === routePaneId) pendingNavigationPaneRef.current = null;
    activeRef.current = active;
    const requested = routePaneId !== null && requestedRoutesRef.current.has(routePaneId);
    if (!coveredChanged && requested) return;
    clearRouteFollow();
  }, [routePaneId, active, clearRouteFollow]);
  useEffect(() => clearRouteFollow, [clearRouteFollow]);
  useEffect(() => {
    if (!active) useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(undefined);
    return () => useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(undefined);
  }, [active]);

  const overviewPaneRef = useRef<string | null | undefined>(undefined);
  const highlightOverviewPane = useCallback((paneId: string | null) => {
    if (overviewPaneRef.current === paneId) return;
    overviewPaneRef.current = paneId;
    const pane =
      paneId === null ? undefined : workspaceRef.current?.getScene().paneById.get(paneId);
    const data = pane?.data as ThreadPaneData | WorkspaceDraft | undefined;
    const key = !data
      ? null
      : "draftId" in data
        ? `draft:${data.draftId}`
        : scopedThreadKey(scopeThreadRef(data.environmentId, data.threadId));
    useWorkspaceFocusedThreadStore.getState().setOverviewRowKey(key);
  }, []);
  useEffect(() => {
    if (!overview || !active) return;
    highlightOverviewPane(workspaceRef.current?.getSnapshot().focusedPaneId ?? null);
    return () => {
      overviewPaneRef.current = undefined;
      useWorkspaceFocusedThreadStore.getState().setOverviewRowKey(undefined);
    };
  }, [active, overview, highlightOverviewPane]);

  const onFocusedPaneFrame = useCallback(
    (frame: WorkspaceFocusedPaneFrame | null, moving: boolean) => {
      syncMaximized();
      setCaptureActivity(
        !alwaysLive && activeRef.current && fullScreenPhaseRef.current === null,
        moving,
      );
      lifecycle?.setMoving(activeRef.current && moving);
      if (alwaysLive) setLiveCameraMoving(activeRef.current && moving);
      const snapshot = workspaceRef.current?.getSnapshot();
      if (snapshot?.presentationMode === "overview") {
        const selected = snapshot.focusedPaneId ?? null;
        if (activeRef.current) highlightOverviewPane(selected);
        lifecycle?.setOverviewFocus(selected);
        lifecycle?.setFocus(null);
        return;
      }
      const paneId = frame?.paneId ?? workspaceRef.current?.getSnapshot().focusedPaneId ?? null;
      if (paneId === focusedPaneIdRef.current || !activeRef.current) return;
      focusedPaneIdRef.current = paneId;
      syncFocusedRowHeight();
      if (paneId === null) {
        lifecycle?.setFocus(null);
        useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(null);
        scheduleRouteFollow(() => {
          if (focusedPaneIdRef.current !== null || routePaneIdRef.current === null) return;
          void router.navigate({ to: "/" });
        });
        return;
      }
      const tool = getPanes().find((pane) => pane.paneId === paneId);
      const routeTarget = tool ? threadPaneId(tool.environmentId, tool.threadId) : paneId;
      if (pendingNavigationPaneRef.current !== routeTarget) pendingNavigationPaneRef.current = null;
      clearRouteFollow();
      const draftId = draftIdByPaneIdRef.current.get(paneId);
      if (draftId !== undefined) {
        lifecycle?.setFocus(null);
        useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(null);
        if (paneId === routePaneIdRef.current) return;
        scheduleRouteFollow(() => {
          if (focusedPaneIdRef.current !== paneId) return;
          requestedRoutesRef.current.add(paneId);
          void router.navigate({ to: "/draft/$draftId", params: { draftId } });
        });
        return;
      }
      const data = paneData.get(routeTarget);
      if (!data) return;
      useWorkspaceFocusedThreadStore
        .getState()
        .setFocusedThreadKey(scopedThreadKey(scopeThreadRef(data.environmentId, data.threadId)));
      if (!tool) lifecycle?.setFocus(paneId);
      scheduleRouteFollow(() => {
        if (
          routeTarget === routePaneIdRef.current ||
          routeTarget === pendingNavigationPaneRef.current ||
          focusedPaneIdRef.current !== paneId
        )
          return;
        requestedRoutesRef.current.add(routeTarget);
        void router.navigate({ to: "/$environmentId/$threadId", params: data });
      });
    },
    [
      alwaysLive,
      getPanes,
      highlightOverviewPane,
      syncFocusedRowHeight,
      syncMaximized,
      lifecycle,
      paneData,
      router,
      scheduleRouteFollow,
      clearRouteFollow,
      setCaptureActivity,
    ],
  );

  useEffect(() => {
    const followNow = (event: Event) => {
      const follow = pendingRouteRef.current;
      if (!follow) return;
      if (event instanceof KeyboardEvent) {
        const modifierOnly = ["Alt", "Control", "Meta", "Shift"].includes(event.key);
        const navigating = event.altKey && (event.key.startsWith("Arrow") || event.code === "KeyO");
        if (modifierOnly || navigating) return;
      }
      follow();
    };
    window.addEventListener("keydown", followNow, true);
    window.addEventListener("pointerdown", followNow, true);
    return () => {
      window.removeEventListener("keydown", followNow, true);
      window.removeEventListener("pointerdown", followNow, true);
    };
  }, []);

  useEffect(() => {
    if (!lifecycle) return;
    if (!active) {
      lifecycle.setMoving(false);
      return;
    }
    const snapshot = workspaceRef.current?.getSnapshot();
    if (!snapshot || snapshot.presentationMode === "overview") return;
    const paneId = snapshot.focusedPaneId;
    if (paneId && paneId !== focusedPaneIdRef.current && paneData.has(paneId)) {
      focusedPaneIdRef.current = paneId;
      lifecycle.setOverviewFocus(paneId);
      lifecycle.setFocus(paneId);
    }
  }, [active, lifecycle, paneData]);

  const pendingRoutePaneRef = useRef<string | null>(null);
  const suppressDraftRouteFocusRef = useRef(false);
  const focusRoutePane = useEffectEvent((paneId: string, restoring: boolean) => {
    if (requestedRoutesRef.current.delete(paneId)) return;
    if (suppressDraftRouteFocusRef.current) return;
    if (restoring && savedLayout) {
      const { column, row, split } = savedLayout.cursor;
      const saved = savedLayout.columns.find(
        (candidate) =>
          candidate.planeIndex === row && (candidate.slotIndex ?? candidate.index) === column,
      )?.cells[split]?.paneId;
      const restored = panes?.find((pane) => pane.paneId === saved);
      const tool =
        getPanes().find((pane) => pane.paneId === saved) ??
        (restored?.surfaceKind !== "thread" && restored?.data ? (restored.data as ToolPane) : null);
      if (tool && threadPaneId(tool.environmentId, tool.threadId) === paneId) return;
    }
    setDismissedPaneIds((current) => withoutPane(current, paneId));
    if (isSettledThreadPane(paneId)) {
      setOpenedSettledPaneIds((current) =>
        current.has(paneId) ? current : new Set([...current, paneId]),
      );
    }
    if (parkedChatPaneIds.has(paneId)) applyChatTabs((groups) => selectChatTab(groups, paneId));
    if (!panes?.some((pane) => pane.paneId === paneId)) {
      pendingRoutePaneRef.current = paneId;
      return;
    }
    pendingRoutePaneRef.current = null;
    workspaceRef.current?.focusPane(paneId, { exitOverview: true });
  });

  const restoredRouteRef = useRef(false);
  useEffect(() => {
    if (initialPanes === null || (!alwaysLive && lifecycle === null)) return;
    const restoring = !restoredRouteRef.current;
    restoredRouteRef.current = true;
    // oxlint-disable-next-line react/set-state-in-effect -- Follows the router: focuses the pane the current route names.
    if (routePaneId) focusRoutePane(routePaneId, restoring);
  }, [alwaysLive, initialPanes, lifecycle, routePaneId]);

  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", (event) => {
        const match = router
          .matchRoutes(event.toLocation)
          .find((routeMatch) => routeMatch.routeId === "/_chat/$environmentId/$threadId");
        const params = match?.params as { environmentId?: string; threadId?: string } | undefined;
        if (params?.environmentId && params.threadId) {
          const paneId = threadPaneId(params.environmentId, params.threadId);
          if (!requestedRoutesRef.current.has(paneId)) {
            pendingNavigationPaneRef.current = paneId === routePaneIdRef.current ? null : paneId;
            focusRoutePane(paneId, false);
          }
        } else {
          pendingNavigationPaneRef.current = null;
        }
      }),
    [router],
  );

  useEffect(() => {
    const pending = pendingRoutePaneRef.current;
    if (pending && panes?.some((pane) => pane.paneId === pending)) focusRoutePane(pending, false);
  }, [panes]);

  const navigateAway = useCallback(
    (href: string) => {
      const parts = href.split("?")[0]?.split("#")[0]?.split("/").filter(Boolean) ?? [];
      if (parts.length === 2 && parts[0] !== "draft") {
        const targetPaneId = threadPaneId(
          decodeURIComponent(parts[0]!),
          decodeURIComponent(parts[1]!),
        );
        if (
          panesRef.current?.some(
            (pane) => pane.paneId === targetPaneId && pane.surfaceKind === "draft",
          )
        ) {
          requestedRoutesRef.current.add(targetPaneId);
        }
      }
      void router.navigate({ href });
    },
    [router],
  );

  const newThread = useNewThreadHandler();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  const resolveDraftProject = useCallback((paneId: string | null | undefined) => {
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
    return firstProject ? scopeProjectRef(firstProject.environmentId, firstProject.id) : undefined;
  }, []);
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
    [getPanes],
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
        let createdPaneId: string | null = null;
        void newThread(project, {
          fresh: true,
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: project.environmentId, ...created });
            pendingDraftOpsRef.current.set(createdPaneId, op);
          },
        })
          .then((draft) => {
            if (!draft) {
              if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
              return;
            }
            const added = draftPaneId({ environmentId: project.environmentId, ...draft });
            if (pendingDraftOpsRef.current.delete(added)) {
              if (op.kind === "dock") {
                pendingDockRef.current.set(added, { anchorPaneId: paneId!, side: "new-column" });
              }
              pendingFocusPaneIdRef.current = added;
            }
          })
          .catch(() => {
            if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
          });
        return;
      }
      const added = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      pendingFocusPaneIdRef.current = added;
      if (paneId && !usesSidebarGroups(layoutMode))
        pendingDockRef.current.set(added, { anchorPaneId: paneId, side: "new-column" });
    },
    [
      addEmpty,
      layoutMode,
      newThread,
      resolveDraftProject,
      resolvePaneOwner,
      startNewEmptyWorkspacePane,
    ],
  );
  const pendingPlacementRef = useRef(new Map<string, PanePlacement>());
  const pendingSplitRef = useRef(new Map<string, SplitPlacement>());
  const pendingDockRef = useRef(
    new Map<
      string,
      {
        anchorPaneId: string;
        side: DockSide;
        destination?: string | null | undefined;
        expiresAt?: number;
      }
    >(),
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
        preferences.focusOnClick ||
        workspaceRef.current?.getSnapshot().focusedPaneId === tool.paneId;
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
      suppressDraftRouteFocusRef.current = true;
      const replaceOp = { kind: "replace", toolPaneId: tool.paneId, shouldFocus } as const;
      let createdPaneId: string | null = null;
      let draft: Awaited<ReturnType<typeof newThread>>;
      try {
        draft = await newThread(project, {
          fresh: true,
          ...(isGroupGrid(layoutMode) && group ? { group } : {}),
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: tool.environmentId, ...created });
            pendingDraftOpsRef.current.set(createdPaneId, replaceOp);
          },
        });
      } catch {
        if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
        return;
      } finally {
        suppressDraftRouteFocusRef.current = false;
      }
      if (!draft) {
        if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
        return;
      }
      const draftId = draftPaneId({ environmentId: tool.environmentId, ...draft });
      const alreadyReplaced = !pendingDraftOpsRef.current.delete(draftId);
      requestedRoutesRef.current.add(draftId);
      if (alreadyReplaced) return;
      if (shouldFocus) pendingFocusPaneIdRef.current = draftId;
      const split = layout && splitPlacementOf(layout, tool.paneId);
      if (split) pendingSplitRef.current.set(draftId, split);
      else if (column)
        pendingPlacementRef.current.set(draftId, {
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
    [fitSplits, layoutMode, newThread, preferences.focusOnClick, remove, rowGap],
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
        suppressDraftRouteFocusRef.current = true;
        const placeOp = {
          kind: "place",
          placement: spot.placement,
          shouldFocus: preferences.focusOnClick,
        } as const;
        let createdPaneId: string | null = null;
        void newThread(project, {
          fresh: true,
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: project.environmentId, ...created });
            pendingDraftOpsRef.current.set(createdPaneId, placeOp);
          },
        })
          .then((draft) => {
            if (!draft) {
              if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
              return;
            }
            const paneId = draftPaneId({ environmentId: project.environmentId, ...draft });
            const alreadyHandled = !pendingDraftOpsRef.current.delete(paneId);
            if (alreadyHandled) return;
            pendingPlacementRef.current.set(paneId, spot.placement);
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
              if (preferences.focusOnClick) liveWorkspace.focusPane(paneId);
              else requestedRoutesRef.current.add(paneId);
            } else if (preferences.focusOnClick) {
              pendingFocusPaneIdRef.current = paneId;
            } else {
              requestedRoutesRef.current.add(paneId);
            }
          })
          .catch(() => {
            if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
          })
          .finally(() => {
            suppressDraftRouteFocusRef.current = false;
          });
        return;
      }
      const paneId = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      pendingPlacementRef.current.set(paneId, spot.placement);
      if (
        preferences.focusOnClick &&
        workspaceRef.current?.getSnapshot().presentationMode === "overview"
      )
        pendingFocusPaneIdRef.current = paneId;
    },
    [
      addEmpty,
      newThread,
      preferences.focusOnClick,
      resolveDraftProject,
      resolvePaneOwner,
      startNewEmptyWorkspacePane,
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
        let createdPaneId: string | null = null;
        void newThread(project, {
          fresh: true,
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: project.environmentId, ...created });
            pendingDraftOpsRef.current.set(createdPaneId, splitOp);
          },
        })
          .then((draft) => {
            if (!draft) {
              if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
              return;
            }
            const added = draftPaneId({ environmentId: project.environmentId, ...draft });
            if (pendingDraftOpsRef.current.delete(added)) {
              pendingSplitRef.current.set(added, { anchorPaneId: paneId, position: "below" });
              pendingFocusPaneIdRef.current = added;
            }
          })
          .catch(() => {
            if (createdPaneId) pendingDraftOpsRef.current.delete(createdPaneId);
          });
        return;
      }
      const added = addEmpty(
        { environmentId: resolved.owner.environmentId, threadId: resolved.owner.threadId },
        resolved.after,
      );
      pendingSplitRef.current.set(added, { anchorPaneId: paneId, position: "below" });
      pendingFocusPaneIdRef.current = added;
    },
    [addEmpty, newThread, resolveDraftProject, resolvePaneOwner],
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
    [fitSplits, layoutMode, rowGap],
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
  }, [columnWidthCap, fullScreen, paneViewport]);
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
            if (cell.paneId) pendingRippleColumnsRef.current.set(cell.paneId, slot);
          }
        }
      }
    },
    [],
  );
  const closeWorkspacePane = useCallback(
    async (pane: WorkspacePane, ripple: boolean, onClosed?: (paneId: string) => void) => {
      const tool = toolController.getPanes().find((candidate) => candidate.paneId === pane.paneId);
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
        if (pane.surfaceKind === "draft" && routePaneIdRef.current === pane.paneId)
          setTimeout(() => {
            const focused = workspaceRef.current?.getSnapshot().focusedPaneId;
            const owner =
              toolController.getPanes().find((candidate) => candidate.paneId === focused) ??
              (panesRef.current?.find(
                (candidate) => candidate.paneId === focused && candidate.surfaceKind === "thread",
              )?.data as ThreadPaneData | undefined);
            if (!owner) {
              void router.navigate({ to: "/" });
              return;
            }
            requestedRoutesRef.current.add(threadPaneId(owner.environmentId, owner.threadId));
            void router.navigate({
              to: "/$environmentId/$threadId",
              params: { environmentId: owner.environmentId, threadId: owner.threadId },
            });
          });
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
        if (surfaces.length === 0) remove(tool.paneId);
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
      recordRippleColumns,
      remove,
      router,
      settleChatPane,
      toolController,
    ],
  );
  const onPaneClose = useCallback(
    (pane: WorkspacePane) => closeWorkspacePane(pane, preferences.rippleDelete),
    [closeWorkspacePane, preferences.rippleDelete],
  );
  const [selectedOverviewPaneIds, setSelectedOverviewPaneIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const visibleOverviewSelection = useMemo(() => {
    if (!overview || !panes || selectedOverviewPaneIds.size === 0) return new Set<string>();
    const liveIds = new Set(panes.map((pane) => pane.paneId));
    return new Set([...selectedOverviewPaneIds].filter((id) => liveIds.has(id)));
  }, [overview, panes, selectedOverviewPaneIds]);
  const closeSelectedOverviewPanes = useCallback(
    async (ripple: boolean) => {
      if (visibleOverviewSelection.size === 0) return;
      const scene = workspaceRef.current?.getScene();
      const targets = [...visibleOverviewSelection]
        .map((paneId) => scene?.paneById.get(paneId))
        .filter((pane): pane is WorkspacePane => pane !== undefined);
      if (targets.length === 0) return;
      const layoutBeforeClose = workspaceRef.current?.getLayout();
      setSelectedOverviewPaneIds(new Set());
      const closedIds = new Set<string>();
      for (const pane of targets) {
        await closeWorkspacePane(pane, false, (id) => closedIds.add(id));
      }
      if (ripple && closedIds.size > 0) recordRippleColumns(closedIds, layoutBeforeClose);
    },
    [closeWorkspacePane, recordRippleColumns, visibleOverviewSelection],
  );
  useEffect(() => {
    if (!active || !overview || visibleOverviewSelection.size === 0) return;
    const isEditableOrModalTarget = (target: EventTarget | null) => {
      const element =
        target instanceof HTMLElement
          ? target
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
      if (!element) return false;
      return Boolean(
        element.isContentEditable ||
        element.closest(
          'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"], [aria-modal="true"]',
        ),
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableOrModalTarget(event.target)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedOverviewPaneIds(new Set());
      } else if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        event.stopPropagation();
        void closeSelectedOverviewPanes(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, closeSelectedOverviewPanes, overview, visibleOverviewSelection.size]);
  const handleStagePointerDownCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!overview || event.button !== 0 || (!event.metaKey && !event.ctrlKey)) return;
      const paneEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-onirigiri-slot="pane"]',
      );
      const paneId = paneEl?.dataset.onirigiriPaneId;
      if (!paneId) return;
      event.preventDefault();
      event.stopPropagation();
      setSelectedOverviewPaneIds((current) => {
        const next = new Set(current);
        if (next.has(paneId)) next.delete(paneId);
        else next.add(paneId);
        return next;
      });
    },
    [overview],
  );
  const handleStageClickCapture = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!overview || (!event.metaKey && !event.ctrlKey)) return;
      const paneEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-onirigiri-slot="pane"]',
      );
      if (!paneEl?.dataset.onirigiriPaneId) return;
      event.preventDefault();
      event.stopPropagation();
    },
    [overview],
  );

  const navigateFromTerminal = useCallback<OnirigiriWorkspaceHandle["focus"]>(
    (direction) => workspaceRef.current?.focus(direction) ?? false,
    [],
  );

  const closeChatPane = useCallback((paneId: string) => {
    void workspaceRef.current?.closePane(paneId);
  }, []);
  const togglePaneMaximized = useCallback(
    (paneId: string) => {
      if (preferences.maximizeAll) {
        changeWorkspacePreferences({ maximizeAll: false });
        return;
      }
      if (!preferences.maximizeOnePane) {
        workspaceRef.current?.focusPane(paneId);
        changeWorkspacePreferences({ maximizeAll: true });
        return;
      }
      const entering = workspaceRef.current?.getSnapshot().maximizedPaneId !== paneId;
      if (!entering) {
        workspaceRef.current?.togglePaneMaximized(paneId);
        syncMaximized();
        return;
      }
      const reveal = beginMaximizeReveal(paneId);
      flushSync(() => setSnapMaximize(true));
      flushSync(() => {
        workspaceRef.current?.togglePaneMaximized(paneId);
        syncMaximized();
      });
      reveal();
    },
    [
      changeWorkspacePreferences,
      preferences.maximizeAll,
      preferences.maximizeOnePane,
      syncMaximized,
    ],
  );
  const fullScreenBeforeMaximize = useRef(preferences.maximizeAll);
  useEffect(() => {
    const wasFullScreen = fullScreenBeforeMaximize.current;
    fullScreenBeforeMaximize.current = preferences.maximizeAll;
    if (!preferences.maximizeAll || maximizedPaneId === null) return;
    workspaceRef.current?.togglePaneMaximized(maximizedPaneId);
    syncMaximized();
    if (wasFullScreen) changeWorkspacePreferences({ maximizeAll: false });
  }, [changeWorkspacePreferences, maximizedPaneId, preferences.maximizeAll, syncMaximized]);
  const focusSurfacePane = useCallback(
    (paneId: string) => {
      if (workspaceRef.current?.focusPane(paneId, { exitOverview: true })) return;
      pendingFocusPaneIdRef.current = paneId;
      applyChatTabs((groups) => selectChatTab(groups, paneId));
      setDismissedPaneIds((current) => withoutPane(current, paneId));
      if (isSettledThreadPane(paneId)) {
        setOpenedSettledPaneIds((current) =>
          current.has(paneId) ? current : new Set([...current, paneId]),
        );
      }
    },
    [applyChatTabs],
  );
  const knownChatKey = useMemo(
    () =>
      [
        shownThreadKey,
        ...(JSON.parse(draftKey) as WorkspaceDraft[]).map((draft) => draftPaneId(draft)),
      ].join("\n"),
    [draftKey, shownThreadKey],
  );
  useEffect(() => {
    if (!panes) return;
    const known = new Set(knownChatKey.split("\n"));
    applyChatTabs((groups) => pruneChatTabs(groups, known));
    dropChatSwapsTo((paneId) => !known.has(paneId));
  }, [applyChatTabs, dropChatSwapsTo, knownChatKey, panes]);
  const chatPane = useCallback(
    (paneId: string) =>
      panesRef.current?.find(
        (pane) =>
          pane.paneId === paneId && (pane.surfaceKind === "thread" || pane.surfaceKind === "draft"),
      ) ?? null,
    [],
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
    [applyChatTabs, dropChatSwapsTo, rememberClosedChat, settleChatPane],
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
      const host = chatTabGroupOf(chatTabs.groupsRef.current, paneId)?.activeId ?? paneId;
      newTabHostRef.current = host;
      const draft = await newThread(scopeProjectRef(data.environmentId, owner.projectId), {
        fresh: true,
        ...(owner.group ? { group: owner.group } : {}),
      });
      if (newTabHostRef.current !== host) return;
      newTabHostRef.current = null;
      if (!draft) return;
      const draftId = draftPaneId({ environmentId: data.environmentId, ...draft });
      pendingFocusPaneIdRef.current = draftId;
      applyChatTabs((groups) => joinChat(groups, host, draftId));
    },
    [applyChatTabs, chatPane, chatTabs.groupsRef, newThread],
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
    [applyChatTabs, chatPane],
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
      const side = kind === "terminal" && preferences.terminalBelow ? "below" : "new-column";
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
          pendingDockRef.current.set(paneId, {
            anchorPaneId: opened[index - 1] ?? chat.paneId,
            side,
          }),
        );
      pendingFocusPaneIdRef.current = opened[0]!;
      if (hidden.length > 0) restorePanes(opened);
      return true;
    },
    [
      addEmpty,
      getHiddenPanes,
      getPanes,
      hidePanes,
      isPaneClosing,
      recordUserAction,
      restorePanes,
      preferences.terminalBelow,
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
        pendingDockRef.current.set(source.tabId, dock);
        void move?.result.then((success) => {
          if (!success && pendingDockRef.current.get(source.tabId) === dock)
            pendingDockRef.current.delete(source.tabId);
        });
        pendingFocusPaneIdRef.current = source.tabId;
        return;
      }
      const added = transferTab(source.paneId, source.tabId, null);
      if (!added) return;
      pendingDockRef.current.set(added, { anchorPaneId: anchor, side });
      pendingFocusPaneIdRef.current = added;
    },
    [applyChatTabs, onDock, transferTab],
  );
  const openTabMenu = useCallback(
    async (source: TabMenuSource, event: React.MouseEvent<HTMLElement>) => {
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
            const group = chatTabGroupOf(chatTabs.groupsRef.current, target.paneId);
            if (group?.tabs.some((tab) => tab.id === source.tabId))
              applyChatTabs((groups) => ({
                groups: moveChatTab(groups, source.tabId, target.index),
                swaps: [],
              }));
            else {
              pendingFocusPaneIdRef.current = source.tabId;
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
    [applyChatTabs, chatTabs.groupsRef, dockTab, getPanes, moveToolTab, transferTab],
  );
  const startTabDrag = useCallback(
    (source: TabDragSource, event: React.PointerEvent<HTMLElement>) =>
      beginTabDrag(event.nativeEvent, source, tabDragHandlers),
    [tabDragHandlers],
  );

  useEffect(() => {
    if (!active || !initialPanes || (!alwaysLive && !lifecycle) || !workspaceRef.current) return;
    bindWorkspace({ focusPane: focusSurfacePane, isPaneClosing });
    return () => bindWorkspace(null);
  }, [active, alwaysLive, bindWorkspace, focusSurfacePane, initialPanes, isPaneClosing, lifecycle]);

  const runPaneTabCommand = useCallback(
    (paneId: string, command: WorkspaceCommand) => {
      const tool = toolController.getPanes().find((candidate) => candidate.paneId === paneId);
      const chatGroup = tool ? null : chatTabGroupOf(chatTabs.groupsRef.current, paneId);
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
    [applyChatTabs, chatTabs.groupsRef, closeChatTab, focusSurfacePane, toolController],
  );

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const command = workspaceCommandForKey(event);
      if (!command && !(event.ctrlKey && event.altKey)) return;
      if (document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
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
              '[data-onirigiri-workspace-id="onirigiri-t3"] [data-onirigiri-slot="pane"]',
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
          const next = !preferences.rippleDelete;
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
    chatPane,
    cycleFocusedColumnWidth,
    move,
    newChatTab,
    pullFocusedPane,
    runPaneTabCommand,
    tabIntoNeighbour,
    changeFocusMode,
    changePreferences,
    focusAnchor,
    preferences.rippleDelete,
  ]);

  const renderPane = useCallback(
    (pane: WorkspacePane, state: OnirigiriPaneRenderState) => {
      const chatGroup = chatTabGroupOf(chatTabs.groups, pane.paneId);
      const withChatTabs = (content: React.ReactNode) => (
        <div className="flex h-full min-h-0 flex-col">
          {chatGroup ? (
            <ChatTabBar
              key="tabs"
              group={chatGroup}
              paneId={pane.paneId}
              onSelect={focusSurfacePane}
              onClose={closeChatTab}
              onDragStart={startTabDrag}
              onMenu={openTabMenu}
              focused={state.focused}
            />
          ) : null}
          <div key="content" className="min-h-0 flex-1">
            {content}
          </div>
        </div>
      );
      if (pane.surfaceKind === "empty-frame") {
        return (
          <div className="flex h-full items-center justify-center p-6">
            <button
              type="button"
              className="rounded-md border border-border bg-secondary/50 px-3 py-1.5 text-sm text-foreground hover:bg-secondary"
              onClick={startNewEmptyWorkspacePane}
            >
              New chat
            </button>
          </div>
        );
      }
      if (pane.surfaceKind === "draft") {
        return (
          <SpatialSurfaceHost
            controller={toolController}
            paneId={pane.paneId}
            focusPane={focusSurfacePane}
            isPaneClosing={isPaneClosing}
            toggles={surfaceToggles}
          >
            {sentHeldDraftPaneIds.has(pane.paneId) ? (
              <ReleaseWhenHidden
                visible={state.visible && active}
                onHidden={() => releaseHeldDraft(pane.paneId)}
              />
            ) : null}
            {withChatTabs(
              <DraftPane
                draftId={(pane.data as WorkspaceDraft).draftId}
                paneId={pane.paneId}
                focused={state.focused}
                maximized={state.maximized || fullScreenRequested}
                onNavigateAway={navigateAway}
                onAddPane={addPaneBeside}
                onClosePane={closeChatPane}
                onToggleMaximized={togglePaneMaximized}
              />,
            )}
          </SpatialSurfaceHost>
        );
      }
      const tool =
        pane.surfaceKind === "thread"
          ? null
          : (toolPanes.find((candidate) => candidate.paneId === pane.paneId) ??
            (pane.data as ToolPane));
      return (
        <SpatialSurfaceHost
          controller={toolController}
          paneId={pane.paneId}
          focusPane={focusSurfacePane}
          isPaneClosing={isPaneClosing}
          toggles={surfaceToggles}
        >
          {tool ? (
            <div className="h-full min-h-0" inert={closingToolPanes.has(pane.paneId)}>
              <ToolPaneView
                pane={tool}
                title={pane.title}
                subtitle={pane.subtitle}
                controls={{
                  maximized: state.maximized || fullScreenRequested,
                  addPane: () => addPaneBeside(pane.paneId),
                  closePane: () => closeChatPane(pane.paneId),
                  toggleMaximized: () => togglePaneMaximized(pane.paneId),
                }}
                isPresent={() =>
                  !isPaneClosing(tool.paneId) &&
                  toolController.getPanes().some((candidate) => candidate.paneId === tool.paneId)
                }
                focused={state.focused && active && !closingToolPanes.has(pane.paneId)}
                visible={state.visible && active}
                onNavigate={navigateFromTerminal}
                onDismissDeviceSetup={(surface) => {
                  toolController.recordUserAction(tool);
                  toolController.clearSurface(tool.paneId, surface.id);
                }}
                onFocusThread={() =>
                  focusSurfacePane(threadPaneId(tool.environmentId, tool.threadId))
                }
                onStartChat={() => void startChatInPane(tool)}
                onSelectProject={(project) => selectPaneProject(tool, project)}
                tabs={{
                  select: (surfaceId) => toolController.selectTab(tool.paneId, surfaceId),
                  close: (surfaceId) => toolController.closeTab(tool.paneId, surfaceId),
                  menu: (surfaceId, event, selectedIds, copyText) =>
                    void openTabMenu(
                      {
                        kind: "tool",
                        tabId: surfaceId,
                        paneId: tool.paneId,
                        tabIds: toolPaneSurfaces(tool).map((surface) => surface.id),
                        copyText,
                        selectedIds,
                      },
                      event,
                    ),
                  dragStart: (surfaceId, event) => {
                    const surface = toolPaneSurfaces(tool).find((entry) => entry.id === surfaceId);
                    startTabDrag(
                      {
                        kind: "tool",
                        tabId: surfaceId,
                        paneId: tool.paneId,
                        title: surface ? toolSurfaceTitle(surface) : "Tab",
                        tabCount: toolPaneSurfaces(tool).length,
                      },
                      event,
                    );
                  },
                }}
              />
            </div>
          ) : (
            withChatTabs(
              <ThreadPane
                thread={pane.data as ThreadPaneData}
                focused={state.focused}
                visible={state.visible}
                settledVisible={state.settledVisible}
                paneId={pane.paneId}
                onNavigateAway={navigateAway}
                maximized={state.maximized}
                fullScreen={fullScreenRequested}
                onAddPane={addPaneBeside}
                onClosePane={closeChatPane}
                onToggleMaximized={togglePaneMaximized}
                fromDraft={
                  sentDraftPaneIds.has(pane.paneId) ||
                  heldDraftPaneIds.has(pane.paneId) ||
                  chatTabs.arrivals.has(pane.paneId)
                }
              />,
            )
          )}
        </SpatialSurfaceHost>
      );
    },
    [
      active,
      addPaneBeside,
      chatTabs.arrivals,
      chatTabs.groups,
      closeChatPane,
      closeChatTab,
      closingToolPanes,
      openTabMenu,
      startTabDrag,
      surfaceToggles,
      focusSurfacePane,
      fullScreenRequested,
      heldDraftPaneIds,
      isPaneClosing,
      navigateAway,
      navigateFromTerminal,
      releaseHeldDraft,
      selectPaneProject,
      sentDraftPaneIds,
      sentHeldDraftPaneIds,
      togglePaneMaximized,
      startChatInPane,
      startNewEmptyWorkspacePane,
      toolController,
      toolPanes,
    ],
  );

  const cardsAwaitingPicture = useRef(new Set<string>());
  useEffect(() => {
    if (!overview) cardsAwaitingPicture.current.clear();
  }, [overview]);
  const renderPanePlaceholder = useCallback(
    (pane: WorkspacePane, presentation?: { readonly variant?: string }) => {
      if (pane.surfaceKind !== "thread") return null;
      const data = pane.data as ThreadPaneData;
      const picture = displayedPictureFor(pane.paneId);
      const inOverview =
        presentation?.variant === "overview" ||
        (presentation === undefined &&
          workspaceRef.current?.getSnapshot().presentationMode === "overview");
      if (
        !picture &&
        !inOverview &&
        (sentDraftPaneIds.has(pane.paneId) ||
          heldDraftPaneIds.has(pane.paneId) ||
          chatTabs.arrivals.has(pane.paneId))
      ) {
        return null;
      }
      const card = (
        <ThreadCard
          variant={inOverview ? "title" : "summary"}
          environmentId={data.environmentId}
          threadId={data.threadId}
        />
      );
      if (!picture) {
        if (inOverview) cardsAwaitingPicture.current.add(pane.paneId);
        return card;
      }
      const fadeIn = inOverview && cardsAwaitingPicture.current.has(pane.paneId);
      const useOverviewThumb =
        inOverview &&
        preferences.overviewZoom !== "auto" &&
        pane.paneId !== focusedPaneIdRef.current;
      return (
        <SavedPanePicture
          key={picture.geometryRevision.endsWith("|compact") ? "compact" : "tiled"}
          image={picture.image}
          cssSize={picture.cssSize}
          preparedUrl={
            useOverviewThumb
              ? overviewPreparedPictureUrl(picture.image)
              : preparedPictureUrl(picture.image)
          }
          pictureUrl={useOverviewThumb ? overviewPictureUrl : pictureUrl}
          summary={card}
          fadeIn={fadeIn}
          mayFade={lifecycle?.isRested}
          onFadeIn={() => cardsAwaitingPicture.current.delete(pane.paneId)}
        />
      );
    },
    [
      chatTabs.arrivals,
      displayedPictureFor,
      heldDraftPaneIds,
      lifecycle,
      overviewPictureUrl,
      overviewPreparedPictureUrl,
      sentDraftPaneIds,
      pictureUrl,
      preferences.overviewZoom,
      preparedPictureUrl,
    ],
  );

  const [stageElement, setStageElement] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!stageElement) return;
    for (const element of stageElement.querySelectorAll<HTMLElement>(
      '[data-onirigiri-slot="pane"]',
    )) {
      const id = element.dataset.onirigiriPaneId;
      if (id && visibleOverviewSelection.has(id)) {
        element.dataset.spatialOverviewSelected = "true";
      } else {
        delete element.dataset.spatialOverviewSelected;
      }
    }
  }, [stageElement, visibleOverviewSelection]);
  useLayoutEffect(() => {
    if (
      active &&
      stageElement &&
      initialPanes &&
      (alwaysLive || lifecycle) &&
      showMinimap &&
      !overview
    )
      return watchMinimapComposer(stageElement);
  }, [active, stageElement, initialPanes, alwaysLive, lifecycle, showMinimap, overview]);
  const attachStage = useCallback(
    (element: HTMLDivElement | null) => {
      stageRef(element);
      setStageElement(element);
    },
    [stageRef],
  );
  useLayoutEffect(() => {
    if (!stageElement) return;
    const sync = () => {
      if (lifecycle?.isCameraMoving()) stageElement.setAttribute("data-spatial-camera-moving", "");
      else stageElement.removeAttribute("data-spatial-camera-moving");
    };
    sync();
    return lifecycle?.subscribeMotion(sync);
  }, [lifecycle, stageElement]);
  const getFocusedPaneId = useCallback(() => focusedPaneIdRef.current, []);
  const emptySpotCellsRef = useRef<readonly EmptySpot[]>([]);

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
  }, [active, addPaneAt]);

  return (
    <WorkspaceTooltips>
      <LinkPullRequestDialogHost />
      <div
        ref={attachStage}
        inert={!active}
        className="spatial-workspace relative flex h-full w-full flex-col"
        data-spatial-navigation-bar={String(preferences.navigationBar)}
        data-spatial-narrow={String(
          stageViewport.width > 0 && stageViewport.width <= COMPACT_STAGE_WIDTH,
        )}
        data-spatial-maximized={String(maximizedPaneId !== null)}
        data-spatial-full-screen-transition={fullScreenPhase ?? undefined}
        onPointerDownCapture={handleStagePointerDownCapture}
        onClickCapture={handleStageClickCapture}
      >
        <WorkspaceToolbar
          navigationInFlyout={navigationInFlyout}
          overview={overview}
          alignment={alignment}
          preferences={preferences}
          focusedRowHeight={focusedRowHeight}
          maxRowHeight={
            stageViewport.compact
              ? Math.min(stageViewport.height, maxRowHeight ?? stageViewport.height)
              : rowHeightLimit
          }
          maxColumnWidth={stageViewport.compact ? null : maxColumnWidth}
          stageWidth={stageViewport.width}
          onPreferencesChange={changeWorkspacePreferences}
          {...layoutSettings}
          controlsRef={setControlsContainer}
          shortcuts={SHORTCUTS}
        />
        <WorkspaceShortcutsOverlay active={active && !overview} shortcuts={SHORTCUTS} />
        {initialPanes && (alwaysLive || lifecycle) ? (
          <SpatialWorkspaceActiveContext value={active}>
            <PaneLifecycleContext value={lifecycle}>
              <PaneSnapshotContext value={alwaysLive ? null : paneSnapshots}>
                <BrowserSurfaceProjectionContext value={browserProjection}>
                  <OnirigiriWorkspace
                    ref={workspaceRef}
                    ariaLabel="Onirigiri for T3 Code"
                    className="min-h-0 flex-1"
                    compactBreakpoint={fullScreen ? Number.POSITIVE_INFINITY : COMPACT_STAGE_WIDTH}
                    cameraModes={WORKSPACE_CAMERA_MODES}
                    cameraMotion={
                      fullScreenPhase === "swap" || fullScreenPhase === "enter" || snapMaximize
                        ? SNAP_CAMERA
                        : OVERVIEW_CAMERA_MOTION
                    }
                    chromeComponents={WORKSPACE_CHROME}
                    desktopControlsContainer={preferences.navigationBar ? null : controlsContainer}
                    focusAnchor={
                      frameMaximizedPane
                        ? "center"
                        : fitting && focusAnchor === "start"
                          ? "top-left"
                          : focusAnchor
                    }
                    focusCamera={frameMaximizedPane ? "always" : alignment.focusCamera}
                    focusPlacement={frameMaximizedPane ? "anchor" : alignment.focusPlacement}
                    focusHighlight={
                      stageViewport.compact && !overview
                        ? false
                        : preferences.focusHighlightStyle === "fade"
                          ? FADE_FOCUS_HIGHLIGHT
                          : true
                    }
                    getPanePresentation={getPanePresentation}
                    gridAxes={gridAxes}
                    initialPanes={initialPanes}
                    initialLayout={initialLayout}
                    liveContent
                    onFocusedPaneFrame={onFocusedPaneFrame}
                    onLayoutChange={onLayoutChange}
                    onPresentationModeChange={onPresentationModeChange}
                    onPaneClose={onPaneClose}
                    {...(overviewCardWidth === undefined
                      ? {}
                      : {
                          overviewCardMaxWidthPx: overviewCardWidth,
                          overviewCardMinWidthPx: overviewCardWidth,
                        })}
                    paneDefaults={workspacePaneDefaults}
                    renderPane={renderPane}
                    renderPanePlaceholder={renderPanePlaceholder}
                    panePictures={!alwaysLive}
                    showMinimap={showMinimap}
                    minimapPlacement={minimapPlacement}
                    onMinimapPlacementChange={setMinimapPlacement}
                    restPictureFade={!alwaysLive}
                    focusPaneOnPointer={preferences.focusOnClick}
                    shortcutScope={active ? "application" : "workspace"}
                    shortcuts={shortcuts}
                    workspaceId={WORKSPACE_ID}
                  />
                </BrowserSurfaceProjectionContext>
              </PaneSnapshotContext>
            </PaneLifecycleContext>
          </SpatialWorkspaceActiveContext>
        ) : null}
        {active &&
          (showMinimap || (overview && preferences.overviewStatuses)) &&
          stageElement &&
          panes &&
          initialPanes &&
          (alwaysLive || lifecycle) && (
            <PaneStatuses
              minimap={showMinimap}
              overview={overview && preferences.overviewStatuses}
              workspace={stageElement}
              panes={panes}
              groups={chatTabs.groups}
            />
          )}
        {active && labels && stageElement && initialPanes && (alwaysLive || lifecycle) && (
          <GroupLabels
            workspace={stageElement}
            labels={labels}
            columns={layoutMode !== "group-rows"}
            overview={overview}
            showColors={preferences.groupColors}
          />
        )}
        <EmptySpotGrid
          stage={stageElement}
          enabled={
            active &&
            maximizedPaneId === null &&
            initialPanes !== null &&
            (alwaysLive || lifecycle !== null)
          }
          subscribeMotion={lifecycle?.subscribeMotion}
          isCameraMoving={lifecycle?.isCameraMoving}
          getLayout={getLayout}
          getFocusedPaneId={getFocusedPaneId}
          defaultRowHeight={
            typeof rowHeight === "number"
              ? Math.min(rowHeight, rowHeightLimit ?? rowHeight)
              : rowHeightLimit
          }
          revision={`${layoutRevision}|${panes?.length ?? 0}|${overview}|${preferences.showGrid}`}
          mode={layoutMode}
          showGrid={preferences.showGrid}
          cellsRef={emptySpotCellsRef}
          onAdd={addPaneAt}
        />
        <FullScreenBorder ref={fullScreenBorderRef} />
        <TabDragOverlay />
        {active && overview && visibleOverviewSelection.size > 0 && (
          <div
            className="spatial-overview-selection-bar"
            role="toolbar"
            aria-label="Selected panes"
          >
            <span className="spatial-overview-selection-bar__count">
              {visibleOverviewSelection.size} selected
            </span>
            <button
              type="button"
              className="spatial-overview-selection-bar__btn spatial-overview-selection-bar__btn--danger"
              onClick={() => void closeSelectedOverviewPanes(true)}
            >
              Ripple delete
            </button>
            <button
              type="button"
              className="spatial-overview-selection-bar__btn"
              onClick={() => void closeSelectedOverviewPanes(false)}
            >
              Close
            </button>
            <button
              type="button"
              className="spatial-overview-selection-bar__btn"
              onClick={() => setSelectedOverviewPaneIds(new Set())}
            >
              Clear
            </button>
          </div>
        )}
        {pictureStatusRequested ? <PictureStatusPanel read={readPictureStatus} /> : null}
      </div>
    </WorkspaceTooltips>
  );
}

function ReleaseWhenHidden({ visible, onHidden }: { visible: boolean; onHidden: () => void }) {
  useEffect(() => {
    if (!visible) onHidden();
  }, [onHidden, visible]);
  return null;
}
