import { PaneLoading, ThreadCard } from "./ThreadCard";
import { flushPaneVisualChanges } from "./paneVisualChanges";
import { useOnirigiriPaneContentReady, useOnirigiriPaneInteractive } from "@riteofstring/onirigiri";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useParams,
} from "@tanstack/react-router";
import {
  createContext,
  useCallback,
  memo,
  startTransition,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ChatViewHostContext } from "@t3tools/web/src/components/chatViewHost";
import { ChatViewActivityContext } from "@t3tools/web/src/components/chatViewActivity";
import { ChatViewContentReadyProvider } from "@t3tools/web/src/components/chatViewContentReady";
import type { ChatComposerHandle } from "@t3tools/web/src/components/chat/ChatComposer";
import {
  ComposerHandleContext,
  type ComposerHandleRef,
  useComposerHandleContext,
} from "@t3tools/web/src/composerHandleContext";
import { PaneWindowControls } from "@t3tools/web/src/components/chat/PanelLayoutControls";
import {
  ChatPaneControlsContext,
  type ChatPaneControls,
} from "@t3tools/web/src/components/chatPaneControls";
import { PoppedOutThreadState } from "@t3tools/web/src/components/ThreadPopoutHost";
import { useThreadPopout } from "@t3tools/web/src/threadPopoutStore";
import { ThreadRouteView } from "@t3tools/web/src/components/ThreadRouteView";
import {
  useThreadHistory,
  useThreadProjection,
  useThreadShell,
  useThreadStatus,
} from "@t3tools/web/src/state/entities";
import { resolveThreadRouteTarget } from "@t3tools/web/src/threadRoutes";
import {
  PanelAnimationSuppressionProvider,
  usePanelAnimationSettings,
  usePanelNavigationSuppression,
} from "@t3tools/web/src/panelAnimations";

import { usePaneActivity } from "./paneActivity";
import { enqueueLiveOffscreenMount } from "./liveMountQueue";
import { PaneScrollState, type SavedScrollPosition } from "./PaneScrollState";
import { ThreadDataReady } from "./ThreadDataReady";
import { PaneLifecycleContext, usePaneMounted } from "./paneLifecycle";
import { pictureLog, pictureStatusRequested } from "./PictureStatusPanel";
import { PICTURE_IDLE_BUDGET_MS } from "./panePictureIdle";
import { useArrivalTyping } from "./useArrivalTyping";
import { usePaneSnapshotInvalidation } from "./usePaneSnapshotInvalidation";
import { PaneSnapshotContext, usePanePictureTheme } from "./useSavedPanePictures";

export const SpatialWorkspaceActiveContext = createContext(true);

export interface ThreadPaneThread {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

function PaneThreadRoute() {
  const target = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  return target ? <ThreadRouteView target={target} /> : null;
}

const paneRootRoute = createRootRoute({ component: Outlet });
const paneRouteTree = paneRootRoute.addChildren([
  createRoute({
    getParentRoute: () => paneRootRoute,
    path: "$environmentId/$threadId",
    component: PaneThreadRoute,
  }),
]);

const MountedPaneRouter = memo(function MountedPaneRouter({
  threadPath,
  onNavigateAway,
}: {
  threadPath: string;
  onNavigateAway: (href: string) => void;
}) {
  const [router] = useState(() => createPaneRouter(threadPath));
  useEffect(
    () =>
      router.history.subscribe(({ location }) => {
        if (location.pathname === threadPath) return;
        onNavigateAway(location.href);
        router.history.replace(threadPath);
      }),
    [onNavigateAway, router, threadPath],
  );
  return <PaneRouter router={router} threadPath={threadPath} />;
});

const PaneRouter = memo(function PaneRouter({
  router,
  threadPath,
}: {
  router: ReturnType<typeof createPaneRouter>;
  threadPath: string;
}) {
  const { active: panelAnimationsActive } = usePanelAnimationSettings();
  const suppressed = usePanelNavigationSuppression(threadPath, panelAnimationsActive);
  return (
    <PanelAnimationSuppressionProvider value={suppressed}>
      <RouterProvider router={router} />
    </PanelAnimationSuppressionProvider>
  );
});

const NEIGHBOUR_MOUNT_DELAY_MS = 300;
const STATUS_WAIT_MS = 1000;
const PICTURE_FADE_MS = 100;
const COMPOSER_EDITOR = '[data-testid="composer-editor"]';

function usePaneContent(
  paneId: string,
  thread: ThreadPaneThread,
  visible: boolean,
  settledVisible: boolean,
  focused: boolean,
  visualRevision: number,
  composerReady: boolean,
  handoff: boolean,
): {
  mounted: boolean;
  lifecycleMounted: boolean;
  preparing: boolean;
  picturable: string | null;
  onContentReadyChange: (ready: boolean) => void;
} {
  const lifecycle = use(PaneLifecycleContext);
  const snapshots = use(PaneSnapshotContext);
  const lifecycleMounted = usePaneMounted(paneId, settledVisible);
  const mounted = lifecycleMounted || handoff;
  const shell = useThreadShell(thread);
  const [contentMounted, setContentMounted] = useState(handoff);
  const [liveAdmitted, setLiveAdmitted] = useState(handoff);
  const renderContent = mounted && contentMounted;
  const projection = useThreadProjection(renderContent ? thread : null)?.projection ?? null;
  const history = useThreadHistory(renderContent ? thread : null);
  const updatedAt = shell?.updatedAt ?? null;
  const projectionUpdatedAt = projection ? DateTime.formatIso(projection.updatedAt) : null;
  const liveOnly = lifecycle === null && snapshots === null;
  const statusSubscribed = mounted && (!liveOnly || focused || visible || liveAdmitted);
  const status = useThreadStatus(statusSubscribed ? thread : null);
  const statusReady = status === "live" || status === "cached" || status === "deleted";
  const [waitedForStatus, setWaitedForStatus] = useState(false);
  useEffect(() => {
    if (!mounted || !visible || statusReady || waitedForStatus) return;
    const timer = setTimeout(() => setWaitedForStatus(true), STATUS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [mounted, statusReady, visible, waitedForStatus]);
  const contentAvailable =
    focused || (liveOnly && !visible ? liveAdmitted : statusReady || waitedForStatus);
  useEffect(() => {
    if (!mounted) {
      setLiveAdmitted(false);
      return;
    }
    if (!liveOnly || focused || visible || liveAdmitted) return;
    return enqueueLiveOffscreenMount(paneId, () => setLiveAdmitted(true));
  }, [focused, liveAdmitted, liveOnly, mounted, paneId, visible]);
  useEffect(() => {
    void settledVisible;
    // oxlint-disable-next-line react/set-state-in-effect -- An unmounted pane drops its content so the next mount is staged again.
    if (!mounted) setContentMounted(false);
    else if (contentAvailable && !contentMounted) {
      const show = () => startTransition(() => setContentMounted(true));
      let idle: number | null = null;
      let dwell: ReturnType<typeof setTimeout> | null = null;
      const prepare = () => {
        if (idle !== null) cancelIdleCallback(idle);
        if (dwell !== null) clearTimeout(dwell);
        idle = dwell = null;
        if (!focused && lifecycle?.isMoving()) {
          return;
        } else if (focused || visible) {
          if (focused || !snapshots?.hasFreshPicture(paneId)) show();
          else dwell = setTimeout(show, NEIGHBOUR_MOUNT_DELAY_MS);
        } else if (liveOnly || lifecycle?.pictureMount(paneId) === "background") {
          show();
        } else
          idle = requestIdleCallback((deadline) => {
            idle = null;
            if (deadline.timeRemaining() < PICTURE_IDLE_BUDGET_MS) prepare();
            else show();
          });
      };
      const unsubscribe = lifecycle?.subscribeMotion(prepare);
      prepare();
      return () => {
        unsubscribe?.();
        if (idle !== null) cancelIdleCallback(idle);
        if (dwell !== null) clearTimeout(dwell);
      };
    }
  }, [
    contentAvailable,
    contentMounted,
    focused,
    lifecycle,
    liveOnly,
    mounted,
    paneId,
    settledVisible,
    snapshots,
    visible,
  ]);
  useEffect(() => {
    if (contentMounted) lifecycle?.contentMounted(paneId);
  }, [contentMounted, lifecycle, paneId]);
  const synced = status === "live" || status === "deleted";
  const pictureTheme = usePanePictureTheme();
  const running = threadRuntimeIsActive(shell?.runtime);
  const [contentRevision, setContentRevision] = useState({ updatedAt, projectionUpdatedAt });
  const nextProjectionUpdatedAt = renderContent
    ? projectionUpdatedAt
    : contentRevision.projectionUpdatedAt;
  if (
    !running &&
    (contentRevision.updatedAt !== updatedAt ||
      contentRevision.projectionUpdatedAt !== nextProjectionUpdatedAt)
  )
    setContentRevision({ updatedAt, projectionUpdatedAt: nextProjectionUpdatedAt });
  const revision = `${contentRevision.updatedAt}|${contentRevision.projectionUpdatedAt}|${pictureTheme}`;
  const [settled, setSettled] = useState(false);
  const [viewReady, setViewReady] = useState(false);
  const contentReady = status === "deleted" || (viewReady && !history.loading);
  const prepared = renderContent && synced && contentReady && settled;
  const [presented, setPresented] = useState(false);
  if (presented && !renderContent) setPresented(false);
  else if (!presented && prepared) setPresented(true);

  useEffect(() => () => void pictureLog.producers.delete(paneId), [paneId]);

  const arrival = useRef<{ start: number; marks: Record<string, number> } | null>(null);
  useEffect(() => {
    if (!pictureStatusRequested) return;
    if (!focused) {
      arrival.current = null;
      return;
    }
    const { start, marks } = (arrival.current ??= { start: performance.now(), marks: {} });
    const stages = {
      loaded: renderContent,
      synced,
      history: !history.loading,
      view: viewReady,
      settled,
      shown: presented,
    };
    pictureLog.arrival = `${Object.entries(stages)
      .map(([stage, done]) =>
        done
          ? `${stage} +${Math.round((marks[stage] ??= performance.now()) - start)}`
          : `${stage} …`,
      )
      .join(", ")} (server status: ${status ?? "none"})`;
  }, [focused, history.loading, presented, renderContent, settled, status, synced, viewReady]);

  useLayoutEffect(() => {
    snapshots?.markSynced?.(
      paneId,
      prepared && projectionUpdatedAt !== null
        ? { updatedAt: projectionUpdatedAt, theme: pictureTheme }
        : null,
      visualRevision,
    );
    return () => snapshots?.markSynced?.(paneId, null);
  }, [projectionUpdatedAt, paneId, pictureTheme, prepared, snapshots, visualRevision]);

  const [composerShown, setComposerShown] = useState(false);
  if (composerShown && !renderContent) setComposerShown(false);
  else if (!composerShown && renderContent && composerReady) setComposerShown(true);

  useOnirigiriPaneContentReady(
    renderContent && (composerShown || presented || handoff),
    `${revision}|${presented && !prepared}|${visualRevision}`,
  );

  const readFocused = useEffectEvent(() => focused);
  useEffect(() => {
    if (!renderContent || !synced || !contentReady) return;
    if (readFocused() || lifecycle?.pictureMount(paneId) === "background") {
      const frame = requestAnimationFrame(() => setSettled(true));
      return () => {
        cancelAnimationFrame(frame);
        setSettled(false);
      };
    }
    const idle = requestIdleCallback(() => setSettled(true));
    return () => {
      cancelIdleCallback(idle);
      setSettled(false);
    };
  }, [contentReady, lifecycle, paneId, renderContent, synced]);

  return {
    mounted: renderContent,
    lifecycleMounted,
    preparing: renderContent && !presented,
    onContentReadyChange: setViewReady,
    picturable:
      prepared &&
      !running &&
      projectionUpdatedAt !== null &&
      updatedAt !== null &&
      projectionUpdatedAt >= updatedAt
        ? revision
        : null,
  };
}

function createPaneRouter(threadPath: string) {
  return createRouter({
    routeTree: paneRouteTree,
    history: createMemoryHistory({ initialEntries: [threadPath] }),
  });
}

type PaneProps = {
  thread: ThreadPaneThread;
  paneId: string;
  focused: boolean;
  visible: boolean;
  settledVisible: boolean;
  onNavigateAway: (href: string) => void;
  maximized?: boolean;
  fromDraft?: boolean;
};

export const ThreadPane = memo(function ThreadPane(
  props: PaneProps & {
    fullScreen?: boolean;
    onAddPane?: (paneId: string) => void;
    onClosePane?: (paneId: string) => void;
    onToggleMaximized?: (paneId: string) => void;
  },
) {
  const { onAddPane, onClosePane, onToggleMaximized, fullScreen = false, ...body } = props;
  const { paneId, maximized = false } = body;
  const thread = useMemo(
    () => ({ environmentId: props.thread.environmentId, threadId: props.thread.threadId }),
    [props.thread.environmentId, props.thread.threadId],
  );
  const paneControls = useMemo(
    () =>
      onAddPane && onClosePane && onToggleMaximized
        ? {
            maximized: maximized || fullScreen,
            addPane: () => onAddPane(paneId),
            closePane: () => onClosePane(paneId),
            toggleMaximized: () => onToggleMaximized(paneId),
          }
        : null,
    [fullScreen, maximized, onAddPane, onClosePane, onToggleMaximized, paneId],
  );
  if (useThreadPopout(thread)) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col">
        {paneControls ? (
          <header className="flex h-[var(--workspace-topbar-height)] shrink-0 justify-end pr-[calc(var(--workspace-controls-right)+1px)]">
            <PaneWindowControls controls={paneControls} />
          </header>
        ) : null}
        <PoppedOutThreadState threadRef={thread} />
      </div>
    );
  }
  return <PaneBody {...body} thread={thread} paneControls={paneControls} />;
});

const PaneBody = memo(function PaneBody({
  thread,
  paneId,
  focused,
  visible,
  settledVisible,
  onNavigateAway,
  maximized = false,
  paneControls,
  fromDraft = false,
}: PaneProps & { paneControls: ChatPaneControls | null }) {
  const lifecycle = use(PaneLifecycleContext);
  const presentedCameraMoving = useSyncExternalStore(
    lifecycle?.subscribeMotion ?? (() => () => {}),
    () => (lifecycle?.isCameraMoving() ?? false) && lifecycle?.holdsLiveInMotion(paneId) !== true,
  );
  const interactive = useOnirigiriPaneInteractive();
  const workspaceActive = use(SpatialWorkspaceActiveContext);
  const liveVisible = workspaceActive && interactive;
  const active = focused && liveVisible && !presentedCameraMoving;
  const threadPath = `/${encodeURIComponent(thread.environmentId)}/${encodeURIComponent(thread.threadId)}`;
  const [visualRevision, setVisualRevision] = useState(0);
  const [composerReady, setComposerReady] = useState(false);
  const [editorAttached, setEditorAttached] = useState(false);
  const deferred = useSyncExternalStore(
    useCallback(
      (notify) => lifecycle?.subscribe(paneId, notify) ?? (() => {}),
      [lifecycle, paneId],
    ),
    () => lifecycle?.timelineDeferred(paneId) ?? false,
  );
  const dataReady = useSyncExternalStore(
    useCallback(
      (notify) => lifecycle?.subscribeDataReady(paneId, notify) ?? (() => {}),
      [lifecycle, paneId],
    ),
    () => lifecycle?.keepsDataReady(paneId) ?? false,
  );
  const [handoff, setHandoff] = useState(fromDraft);
  const { mounted, lifecycleMounted, preparing, picturable, onContentReadyChange } = usePaneContent(
    paneId,
    thread,
    visible,
    settledVisible,
    focused,
    visualRevision,
    composerReady || (focused && editorAttached),
    handoff,
  );
  if (handoff && lifecycleMounted && !deferred && !preparing) setHandoff(false);
  const controls = useMemo(
    () => paneControls && { ...paneControls, loading: preparing },
    [paneControls, preparing],
  );

  const paneComposerRef = usePaneComposerHandle(active, setEditorAttached);
  const { hasBufferedText } = useArrivalTyping({
    active,
    focused,
    mounted,
    editorAttached,
    interactive,
    workspaceActive,
    lifecycle,
    paneComposerRef,
  });

  const contentRef = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef<SavedScrollPosition[]>([]);
  const localStateAtRisk = useRef(false);
  const changedSincePicture = useRef(false);
  const noteLocalEdit = (event: { target: EventTarget }) => {
    if (!(event.target instanceof Element && event.target.closest(COMPOSER_EDITOR)))
      localStateAtRisk.current = true;
    // A picture from before the edit would show the old draft for the length of a move.
    else changedSincePicture.current = true;
  };
  const snapshots = use(PaneSnapshotContext);
  const blocksRemoval = useEffectEvent((transit?: boolean) => {
    flushPaneVisualChanges(paneId);
    if (changedSincePicture.current && snapshots?.hasFreshPicture(paneId))
      changedSincePicture.current = false;
    return (
      localStateAtRisk.current ||
      changedSincePicture.current ||
      hasBufferedText() ||
      maximized ||
      (!transit && !snapshots?.timelinePicture(paneId, "decoded"))
    );
  });
  const prepareRemoval = useEffectEvent(() => {
    const element = contentRef.current;
    if (element?.contains(document.activeElement))
      element.closest<HTMLElement>('[data-onirigiri-slot="pane"]')?.focus({ preventScroll: true });
  });
  useLayoutEffect(
    () =>
      lifecycle?.registerChat(paneId, {
        blocksRemoval: (transit) => blocksRemoval(transit),
        prepareRemoval: () => prepareRemoval(),
      }),
    [lifecycle, paneId],
  );
  useLayoutEffect(() => {
    if (!mounted || (!composerReady && preparing)) return;
    lifecycle?.composerReady(paneId);
  }, [composerReady, lifecycle, mounted, paneId, preparing]);
  const chatShown = mounted && !preparing;
  useEffect(() => {
    lifecycle?.setPresented(paneId, chatShown);
    return () => lifecycle?.setPresented(paneId, false);
  }, [chatShown, lifecycle, paneId]);
  const [pictureLeaving, setPictureLeaving] = useState(false);
  const wasPreparing = useRef(preparing);
  useLayoutEffect(() => {
    const finished = wasPreparing.current && !preparing;
    wasPreparing.current = preparing;
    if (!finished) return;
    setPictureLeaving(true);
    const timer = setTimeout(() => setPictureLeaving(false), PICTURE_FADE_MS);
    return () => clearTimeout(timer);
  }, [preparing]);
  const host = useMemo(
    () => ({
      deferTimeline: deferred && !handoff,
      timelineFallback:
        !handoff && (preparing || pictureLeaving) ? (
          <TimelinePicture paneId={paneId} leaving={!preparing} resized={maximized} />
        ) : null,
      onComposerReady: setComposerReady,
    }),
    [deferred, handoff, maximized, paneId, pictureLeaving, preparing],
  );
  const activity = usePaneActivity(active, liveVisible, contentRef);
  const storedPicture = mounted ? null : (snapshots?.timelinePicture(paneId)?.url ?? null);

  usePaneSnapshotInvalidation({
    paneId,
    active,
    visible,
    mounted,
    picturable,
    contentRef,
    lifecycle,
    snapshots,
    localStateAtRisk,
    changedSincePicture,
    onVisualRevision: setVisualRevision,
  });

  const capturing = mounted && lifecycle?.pictureMount(paneId) === "background";
  const keepCaptureLaidOut = preparing || capturing;
  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!keepCaptureLaidOut || !element) return;
    const liveHost = element.closest<HTMLElement>(".onirigiri-pane__live-content");
    const paneHost = element.closest<HTMLElement>('[data-onirigiri-slot="pane"]');
    if (liveHost) liveHost.dataset.spatialCaptureLive = "";
    if (paneHost) paneHost.dataset.spatialCaptureLive = "";
    return () => {
      if (liveHost) delete liveHost.dataset.spatialCaptureLive;
      if (paneHost) delete paneHost.dataset.spatialCaptureLive;
    };
  }, [keepCaptureLaidOut]);

  return (
    <ChatPaneControlsContext value={controls}>
      <ChatViewActivityContext value={activity}>
        <ComposerHandleContext value={paneComposerRef}>
          <div
            ref={contentRef}
            onInputCapture={noteLocalEdit}
            onKeyDownCapture={leaveComposerOnEscape}
            className="spatial-thread-pane h-full w-full"
            data-spatial-preparing={preparing ? "" : undefined}
            data-spatial-capturing={capturing ? "" : undefined}
          >
            {storedPicture ? (
              <TimelinePicture
                key={storedPicture}
                paneId={paneId}
                leaving={false}
                resized={maximized}
              />
            ) : null}
            <ChatViewHostContext value={lifecycle ? host : null}>
              <ChatViewContentReadyProvider onReadyChange={onContentReadyChange}>
                {mounted ? (
                  <PaneScrollState positions={scrollPositions} ready={!preparing}>
                    <MountedPaneRouter threadPath={threadPath} onNavigateAway={onNavigateAway} />
                  </PaneScrollState>
                ) : dataReady ? (
                  <ThreadDataReady thread={thread} />
                ) : null}
                {mounted || storedPicture ? null : (
                  <ThreadCard
                    variant="summary"
                    environmentId={thread.environmentId}
                    threadId={thread.threadId}
                  />
                )}
              </ChatViewContentReadyProvider>
            </ChatViewHostContext>
          </div>
        </ComposerHandleContext>
      </ChatViewActivityContext>
    </ChatPaneControlsContext>
  );
});

function TimelinePicture({
  paneId,
  leaving,
  resized,
}: {
  paneId: string;
  leaving: boolean;
  resized: boolean;
}) {
  const snapshots = use(PaneSnapshotContext);
  const [stored] = useState(() => snapshots?.timelinePicture(paneId));
  const current = leaving ? stored : snapshots?.timelinePicture(paneId);
  const picture = resized || current?.url !== stored?.url ? null : stored;
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    void picture?.url;
    const element = ref.current;
    const pane = element?.closest<HTMLElement>(".spatial-thread-pane");
    if (!element || !pane) return;
    const box = element.getBoundingClientRect();
    const root = pane.getBoundingClientRect();
    const scale = root.width / pane.offsetWidth || 1;
    setOffset({ x: (root.left - box.left) / scale, y: (root.top - box.top) / scale });
  }, [picture?.url]);
  return (
    <div
      ref={ref}
      className="absolute inset-0 z-10 overflow-hidden bg-background"
      style={{
        opacity: leaving ? 0 : 1,
        transition: `opacity ${PICTURE_FADE_MS}ms linear`,
        pointerEvents: leaving ? "none" : undefined,
      }}
      aria-hidden="true"
    >
      {picture ? (
        <img
          src={picture.url}
          alt=""
          style={{
            position: "absolute",
            left: offset.x,
            top: offset.y,
            width: picture.width,
            height: picture.height,
            maxWidth: "none",
          }}
        />
      ) : (
        <PaneLoading />
      )}
    </div>
  );
}

export function usePaneComposerHandle(
  active: boolean,
  onAttachment?: (attached: boolean) => void,
): ComposerHandleRef {
  const appComposerRef = useComposerHandleContext();
  const [pane] = useState(() => {
    let handle: ChatComposerHandle | null = null;
    let connected: ComposerHandleRef | null = null;
    return {
      ref: {
        get current() {
          return handle;
        },
        set current(next: ChatComposerHandle | null) {
          if (connected && connected.current === handle) connected.current = next;
          handle = next;
          onAttachment?.(next !== null);
        },
      },
      connect(app: ComposerHandleRef) {
        connected = app;
        app.current = handle;
        return () => {
          if (connected && connected.current === handle) connected.current = null;
          connected = null;
        };
      },
    };
  });
  useLayoutEffect(() => {
    if (active && appComposerRef) return pane.connect(appComposerRef);
  }, [active, appComposerRef, pane]);
  return pane.ref;
}

function leaveComposerOnEscape(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const editor = target.closest<HTMLElement>(COMPOSER_EDITOR);
  if (!editor || editor.hasAttribute("aria-controls")) return;
  event.preventDefault();
  editor.blur();
}
