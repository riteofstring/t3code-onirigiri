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
import { useWorkspaceRouting } from "./useWorkspaceRouting";
import { isModalDialogOpen, useWorkspaceShortcuts } from "./useWorkspaceShortcuts";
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

  const {
    pendingFocusPaneIdRef,
    pendingNewTabHostRef,
    pendingRippleColumnsRef,
    pendingPlacementRef,
    pendingSplitRef,
    pendingDockRef,
  } = usePaneReconciliation({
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
        void createDraftPane({
          project,
          op,
          onUnconsumed: (added) => {
            if (op.kind === "dock") {
              pendingDockRef.current.set(added, { anchorPaneId: paneId!, side: "new-column" });
            }
            pendingFocusPaneIdRef.current = added;
          },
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
  const emptySpotCellsRef = useRef<readonly EmptySpot[]>([]);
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
      const replaceOp = { kind: "replace", toolPaneId: tool.paneId, shouldFocus } as const;
      const result = await createDraftPane({
        project,
        op: replaceOp,
        ...(isGroupGrid(layoutMode) && group ? { group } : {}),
        suppressRouteFocus: !shouldFocus,
      });
      if (!result || result.alreadyConsumed) return;
      const draftId = result.paneId;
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
        const placeOp = {
          kind: "place",
          placement: spot.placement,
          shouldFocus: preferences.focusOnClick,
        } as const;
        void createDraftPane({
          project,
          op: placeOp,
          suppressRouteFocus: !preferences.focusOnClick,
          onUnconsumed: (paneId) => {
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
          },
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
        void createDraftPane({
          project,
          op: splitOp,
          onUnconsumed: (added) => {
            pendingSplitRef.current.set(added, { anchorPaneId: paneId, position: "below" });
            pendingFocusPaneIdRef.current = added;
          },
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
  const { closingToolPanes, isPaneClosing, settleChatPane, onPaneClose, onCloseSelectedOverview } =
    useWorkspaceClose({
      rippleDelete: preferences.rippleDelete,
      workspaceRef,
      panesRef,
      routePaneIdRef,
      requestedRoutesRef,
      pendingRippleColumnsRef,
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
      let createdPaneId: string | null = null;
      let draft: Awaited<ReturnType<typeof newThread>>;
      try {
        draft = await newThread(scopeProjectRef(data.environmentId, owner.projectId), {
          fresh: true,
          ...(owner.group ? { group: owner.group } : {}),
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: data.environmentId, ...created });
            pendingNewTabHostRef.current.set(createdPaneId, host);
          },
        });
      } catch (error) {
        if (createdPaneId) pendingNewTabHostRef.current.delete(createdPaneId);
        toastManager.add({
          type: "error",
          title: "Could not create a new chat tab",
          description: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      if (!draft) {
        if (createdPaneId) pendingNewTabHostRef.current.delete(createdPaneId);
        return;
      }
      const draftId = draftPaneId({ environmentId: data.environmentId, ...draft });
      if (!pendingNewTabHostRef.current.delete(draftId)) return;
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
