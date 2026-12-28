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

import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { LinkPullRequestDialogHost } from "@t3tools/web/src/components/pullRequest/LinkPullRequestDialog";
import { readLocalApi } from "@t3tools/web/src/localApi";
import { contextMenuSourceOf } from "@t3tools/web/src/contextMenuSource";
import { mSource, msg } from "gt-react";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { writeTextToClipboard } from "@t3tools/web/src/hooks/useCopyToClipboard";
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
import { usePaneReconciliation } from "./usePaneReconciliation";
import { useWorkspaceClose } from "./useWorkspaceClose";
import { useWorkspacePaneCreation } from "./useWorkspacePaneCreation";
import { useWorkspacePaneRenderers } from "./useWorkspacePaneRenderers";
import { useWorkspaceRouting } from "./useWorkspaceRouting";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";
import { useWorkspaceTabActions } from "./useWorkspaceTabActions";
import { useDraftCreation } from "./useDraftCreation";
import { useOverviewSelection } from "./useOverviewSelection";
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
  const [dismissedPaneIds, setDismissedPaneIds] = useState<ReadonlySet<string>>(() => new Set());
  const [openedSettledPaneIds, setOpenedSettledPaneIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const { settleThread } = useThreadActions();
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
  const parsedDrafts = useMemo(
    () => JSON.parse(draftKey) as (WorkspaceDraft & { promoted: boolean })[],
    [draftKey],
  );
  const { drafts, sentDraftPaneIds, sentHeldDraftPaneIds } = useMemo(() => {
    const shown = new Set(shownThreadKey.split("\n"));
    const sent = new Set<string>();
    const sentHeld = new Set<string>();
    const open = parsedDrafts.flatMap(({ promoted, ...draft }) => {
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
    });
    return { drafts: open, sentDraftPaneIds: sent, sentHeldDraftPaneIds: sentHeld };
  }, [dismissedPaneIds, heldDraftPaneIds, parsedDrafts, shownThreadKey]);
  const unsentDraftPaneIds = parsedDrafts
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
  const getOverlayHosts = useCallback(
    () =>
      workspaceRef.current?.getOverlayHosts?.() ?? {
        stage: null,
        worldSurface: null,
        minimap: null,
      },
    [],
  );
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
    void layoutRevision;
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const layout = workspace.getLayout();
    const next = fitSplits(layout);
    if (next !== layout) workspace.restoreLayout(next, { keepPresentation: true });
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
  const newThread = useNewThreadHandler();
  const { pendingDraftOpsRef, consumeSuppressedDraftRoute, createDraftPane } =
    useDraftCreation(newThread);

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
  const fullScreenPhaseRef = useRef(fullScreenPhase);
  const routePaneId =
    target?.kind === "server"
      ? threadPaneId(target.threadRef.environmentId, target.threadRef.threadId)
      : target?.kind === "draft"
        ? (() => {
            const draft = drafts.find((candidate) => candidate.draftId === target.draftId);
            return draft ? draftPaneId(draft) : null;
          })()
        : null;
  const { requestedRoutesRef, routePaneIdRef, onFocusedPaneFrame, navigateAway } =
    useWorkspaceRouting({
      active,
      alwaysLive,
      overview,
      routePaneId,
      initialPanes,
      panes,
      panesRef,
      paneData,
      draftIdByPaneIdRef,
      savedLayout,
      workspaceRef,
      activeRef,
      focusedPaneIdRef,
      fullScreenPhaseRef,
      lifecycle,
      router,
      getToolPanes: getPanes,
      parkedChatPaneIds,
      applyChatTabs,
      isSettledThreadPane,
      setDismissedPaneIds,
      setOpenedSettledPaneIds,
      consumeSuppressedDraftRoute,
      setCaptureActivity,
      syncMaximized,
      syncFocusedRowHeight,
    });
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

  if (!alwaysLive && lifecycleSeed === null && initialLayout !== null) {
    setLifecycleSeed([threadLayoutPositions(initialLayout), routePaneId]);
  }

  const reconciliationQueue = usePaneReconciliation({
    workspaceId: WORKSPACE_ID,
    gridAxes,
    layoutMode,
    terminalBelow: preferences.terminalBelow,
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
    removeToolPane: remove,
    rowGap,
    fitSplits,
  });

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

  const emptySpotCellsRef = useRef<readonly EmptySpot[]>([]);
  const {
    startNewEmptyWorkspacePane,
    addPaneBeside,
    selectPaneProject,
    startChatInPane,
    addPaneAt,
    addPaneBelow,
    pullFocusedPane,
    cycleFocusedColumnWidth,
  } = useWorkspacePaneCreation({
    active,
    layoutMode,
    focusOnClick: preferences.focusOnClick,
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
  });
  const { closingToolPanes, isPaneClosing, settleChatPane, onPaneClose, onCloseSelectedOverview } =
    useWorkspaceClose({
      rippleDelete: preferences.rippleDelete,
      workspaceRef,
      panesRef,
      routePaneIdRef,
      requestedRoutesRef,
      reconciliationQueue,
      toolController,
      removeToolPane: remove,
      settleThread,
      applyChatTabs,
      setDismissedPaneIds,
      setOpenedSettledPaneIds,
      router,
    });
  const {
    visibleOverviewSelection,
    clearSelection: clearOverviewSelection,
    closeSelectedOverviewPanes,
    handleStagePointerDownCapture,
  } = useOverviewSelection({
    active,
    overview,
    panes,
    workspaceRef,
    onCloseSelected: onCloseSelectedOverview,
  });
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
      reconciliationQueue.enqueueFocus(paneId);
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
    () => [shownThreadKey, ...parsedDrafts.map((draft) => draftPaneId(draft))].join("\n"),
    [parsedDrafts, shownThreadKey],
  );
  useEffect(() => {
    if (!panes) return;
    const known = new Set(knownChatKey.split("\n"));
    applyChatTabs((groups) => pruneChatTabs(groups, known));
    dropChatSwapsTo((paneId) => !known.has(paneId));
  }, [applyChatTabs, dropChatSwapsTo, knownChatKey, panes]);

  const {
    chatPane,
    closeChatTab,
    newChatTab,
    tabIntoNeighbour,
    surfaceToggles,
    openTabMenu,
    startTabDrag,
    runPaneTabCommand,
  } = useWorkspaceTabActions({
    layoutMode,
    terminalBelow: preferences.terminalBelow,
    workspaceRef,
    panesRef,
    reconciliationQueue,
    toolController,
    chatTabGroupsRef: chatTabs.groupsRef,
    applyChatTabs,
    dropChatSwapsTo,
    setDismissedPaneIds,
    setOpenedSettledPaneIds,
    settleChatPane,
    isPaneClosing,
    focusSurfacePane,
    newThread,
    onDock,
  });

  useEffect(() => {
    if (!active || !initialPanes || (!alwaysLive && !lifecycle) || !workspaceRef.current) return;
    bindWorkspace({ focusPane: focusSurfacePane, isPaneClosing });
    return () => bindWorkspace(null);
  }, [active, alwaysLive, bindWorkspace, focusSurfacePane, initialPanes, isPaneClosing, lifecycle]);

  useWorkspaceShortcuts({
    active,
    workspaceId: WORKSPACE_ID,
    workspaceRef,
    emptySpotCellsRef,
    focusAnchor,
    rippleDelete: preferences.rippleDelete,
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
  });

  const { renderPane, renderPanePlaceholder } = useWorkspacePaneRenderers({
    active,
    overview,
    overviewZoom: preferences.overviewZoom,
    fullScreenRequested,
    workspaceRef,
    focusedPaneIdRef,
    lifecycle,
    toolController,
    toolPanes,
    chatTabGroups: chatTabs.groups,
    chatTabArrivals: chatTabs.arrivals,
    closingToolPanes,
    sentDraftPaneIds,
    heldDraftPaneIds,
    sentHeldDraftPaneIds,
    surfaceToggles,
    isPaneClosing,
    focusSurfacePane,
    closeChatPane,
    closeChatTab,
    togglePaneMaximized,
    addPaneBeside,
    startNewEmptyWorkspacePane,
    startChatInPane,
    selectPaneProject,
    releaseHeldDraft,
    navigateAway,
    navigateFromTerminal,
    startTabDrag,
    openTabMenu,
    displayedPictureFor,
    pictureUrl,
    preparedPictureUrl,
    overviewPictureUrl,
    overviewPreparedPictureUrl,
  });

  const [stageElement, setStageElement] = useState<HTMLElement | null>(null);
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
              getOverlayHosts={getOverlayHosts}
              panes={panes}
              groups={chatTabs.groups}
            />
          )}
        {active && labels && stageElement && initialPanes && (alwaysLive || lifecycle) && (
          <GroupLabels
            workspace={stageElement}
            getOverlayHosts={getOverlayHosts}
            labels={labels}
            columns={layoutMode !== "group-rows"}
            overview={overview}
            showColors={preferences.groupColors}
          />
        )}
        <EmptySpotGrid
          stage={stageElement}
          getOverlayHosts={getOverlayHosts}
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
              onClick={clearOverviewSelection}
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
