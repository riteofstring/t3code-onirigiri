import type {
  OnirigiriLayout,
  OnirigiriWorkspaceHandle,
  WorkspaceFocusedPaneFrame,
} from "@riteofstring/onirigiri";
import { useRouter } from "@tanstack/react-router";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useWorkspaceFocusedThreadStore } from "@t3tools/web/src/workspaceFocusedThreadStore";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { selectChatTab, type ChatTabChange, type ChatTabGroups } from "./chatTabs";
import { setLiveCameraMoving } from "./liveMountQueue";
import type { createPaneLifecycleStore } from "./paneLifecycle";
import type { ToolPane } from "./useToolPanes";
import {
  threadPaneId,
  type ThreadPaneData,
  type WorkspaceDraft,
  type WorkspacePaneDefinition,
} from "./useWorkspacePanes";

const ROUTE_SETTLE_MS = 450;

function withoutPane(panes: ReadonlySet<string>, paneId: string) {
  if (!panes.has(paneId)) return panes;
  const next = new Set(panes);
  next.delete(paneId);
  return next;
}

export type WorkspaceRouter = ReturnType<typeof useRouter>;

export interface UseWorkspaceRoutingOptions {
  active: boolean;
  alwaysLive: boolean;
  overview: boolean;
  routePaneId: string | null;
  initialPanes: readonly WorkspacePaneDefinition[] | null;
  panes: readonly WorkspacePaneDefinition[] | null;
  panesRef: RefObject<readonly WorkspacePaneDefinition[] | null>;
  paneData: ReadonlyMap<string, ThreadPaneData>;
  draftIdByPaneIdRef: RefObject<ReadonlyMap<string, string>>;
  savedLayout: OnirigiriLayout | null;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  activeRef: RefObject<boolean>;
  focusedPaneIdRef: RefObject<string | null>;
  fullScreenPhaseRef: RefObject<string | null>;
  lifecycle: ReturnType<typeof createPaneLifecycleStore> | null;
  router: WorkspaceRouter;
  getToolPanes: () => readonly ToolPane[];
  parkedChatPaneIds: ReadonlySet<string>;
  applyChatTabs: (update: (groups: ChatTabGroups) => ChatTabChange) => ChatTabChange;
  isSettledThreadPane: (paneId: string) => boolean;
  setDismissedPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  setOpenedSettledPaneIds: Dispatch<SetStateAction<ReadonlySet<string>>>;
  consumeSuppressedDraftRoute: (paneId: string) => boolean;
  setCaptureActivity: (active: boolean, moving: boolean) => void;
  syncMaximized: () => void;
  syncFocusedRowHeight: () => void;
}

export function useWorkspaceRouting({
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
  getToolPanes,
  parkedChatPaneIds,
  applyChatTabs,
  isSettledThreadPane,
  setDismissedPaneIds,
  setOpenedSettledPaneIds,
  consumeSuppressedDraftRoute,
  setCaptureActivity,
  syncMaximized,
  syncFocusedRowHeight,
}: UseWorkspaceRoutingOptions) {
  const requestedRoutesRef = useRef(new Set<string>());
  const pendingNavigationPaneRef = useRef<string | null>(null);
  const routeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRouteRef = useRef<(() => void) | null>(null);
  const routePaneIdRef = useRef(routePaneId);
  const overviewPaneRef = useRef<string | null | undefined>(undefined);
  const pendingRoutePaneRef = useRef<string | null>(null);
  const restoredRouteRef = useRef(false);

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

  useEffect(() => {
    const coveredChanged = activeRef.current !== active;
    routePaneIdRef.current = routePaneId;
    if (pendingNavigationPaneRef.current === routePaneId) pendingNavigationPaneRef.current = null;
    activeRef.current = active;
    const requested = routePaneId !== null && requestedRoutesRef.current.has(routePaneId);
    if (!coveredChanged && requested) return;
    clearRouteFollow();
  }, [routePaneId, active, activeRef, clearRouteFollow]);

  useEffect(() => clearRouteFollow, [clearRouteFollow]);

  useEffect(() => {
    if (!active) useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(undefined);
    return () => useWorkspaceFocusedThreadStore.getState().setFocusedThreadKey(undefined);
  }, [active]);

  const highlightOverviewPane = useCallback(
    (paneId: string | null) => {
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
    },
    [workspaceRef],
  );

  useEffect(() => {
    if (!overview || !active) return;
    highlightOverviewPane(workspaceRef.current?.getSnapshot().focusedPaneId ?? null);
    return () => {
      overviewPaneRef.current = undefined;
      useWorkspaceFocusedThreadStore.getState().setOverviewRowKey(undefined);
    };
  }, [active, overview, highlightOverviewPane, workspaceRef]);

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
      const tool = getToolPanes().find((pane) => pane.paneId === paneId);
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
      activeRef,
      alwaysLive,
      clearRouteFollow,
      draftIdByPaneIdRef,
      focusedPaneIdRef,
      fullScreenPhaseRef,
      getToolPanes,
      highlightOverviewPane,
      lifecycle,
      paneData,
      router,
      scheduleRouteFollow,
      setCaptureActivity,
      syncFocusedRowHeight,
      syncMaximized,
      workspaceRef,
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
  }, [active, focusedPaneIdRef, lifecycle, paneData, workspaceRef]);

  const focusRoutePane = useEffectEvent((paneId: string, restoring: boolean) => {
    if (requestedRoutesRef.current.delete(paneId)) return;
    if (consumeSuppressedDraftRoute(paneId)) return;
    if (restoring && savedLayout) {
      const { column, row, split } = savedLayout.cursor;
      const saved = savedLayout.columns.find(
        (candidate) =>
          candidate.planeIndex === row && (candidate.slotIndex ?? candidate.index) === column,
      )?.cells[split]?.paneId;
      const restored = panes?.find((pane) => pane.paneId === saved);
      const tool =
        getToolPanes().find((pane) => pane.paneId === saved) ??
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

  useEffect(() => {
    if (initialPanes === null || (!alwaysLive && lifecycle === null)) return;
    const restoring = !restoredRouteRef.current;
    restoredRouteRef.current = true;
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
    [panesRef, router],
  );

  return {
    requestedRoutesRef,
    routePaneIdRef,
    onFocusedPaneFrame,
    navigateAway,
  };
}
