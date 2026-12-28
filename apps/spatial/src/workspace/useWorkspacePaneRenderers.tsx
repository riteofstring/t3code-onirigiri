import type {
  FocusDirection,
  OnirigiriPaneRenderState,
  OnirigiriWorkspaceHandle,
  WorkspacePane,
} from "@riteofstring/onirigiri";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { chatTabGroupOf, type ChatTabGroups } from "./chatTabs";
import { ChatTabBar } from "./ChatTabBar";
import { DraftPane } from "./DraftPane";
import type { createPaneLifecycleStore } from "./paneLifecycle";
import { SavedPanePicture } from "./SavedPanePicture";
import { SpatialSurfaceHost } from "./SpatialSurfaceHost";
import type { TabDragSource } from "./tabDrag";
import type { TabMenuSource } from "./tabMenu";
import { ThreadCard } from "./ThreadCard";
import { ThreadPane } from "./ThreadPane";
import { ToolPaneView } from "./ToolPaneView";
import type { useSavedPanePictures } from "./useSavedPanePictures";
import { toolPaneSurfaces, type ToolPane, type useToolPanes } from "./useToolPanes";
import {
  threadPaneId,
  toolSurfaceTitle,
  type ThreadPaneData,
  type WorkspaceDraft,
} from "./useWorkspacePanes";

function ReleaseWhenHidden({ visible, onHidden }: { visible: boolean; onHidden: () => void }) {
  useEffect(() => {
    if (!visible) onHidden();
  }, [onHidden, visible]);
  return null;
}

export interface WorkspaceSurfaceToggles {
  toggleSidePane: (ref: ScopedThreadRef) => void;
  toggleTerminal: (ref: ScopedThreadRef) => boolean;
  terminalShown: {
    subscribe: (listener: () => void) => () => void;
    get: (ref: ScopedThreadRef) => boolean;
  };
}

export interface UseWorkspacePaneRenderersOptions {
  active: boolean;
  overview: boolean;
  overviewZoom: string;
  fullScreenRequested: boolean;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  focusedPaneIdRef: RefObject<string | null>;
  lifecycle: ReturnType<typeof createPaneLifecycleStore> | null;
  toolController: ReturnType<typeof useToolPanes>;
  toolPanes: readonly ToolPane[];
  chatTabGroups: ChatTabGroups;
  chatTabArrivals: ReadonlySet<string>;
  closingToolPanes: ReadonlySet<string>;
  sentDraftPaneIds: ReadonlySet<string>;
  heldDraftPaneIds: ReadonlySet<string>;
  sentHeldDraftPaneIds: ReadonlySet<string>;
  surfaceToggles: WorkspaceSurfaceToggles;
  isPaneClosing: (paneId: string) => boolean;
  focusSurfacePane: (paneId: string) => void;
  closeChatPane: (paneId: string) => void;
  closeChatTab: (paneId: string) => void;
  togglePaneMaximized: (paneId: string) => void;
  addPaneBeside: (paneId: string) => void;
  startNewEmptyWorkspacePane: () => void;
  startChatInPane: (tool: ToolPane) => Promise<void>;
  selectPaneProject: (
    tool: ToolPane,
    project: { environmentId: EnvironmentId; id: ProjectId },
  ) => void;
  releaseHeldDraft: (paneId: string) => void;
  navigateAway: (href: string) => void;
  navigateFromTerminal: (direction: FocusDirection) => boolean;
  startTabDrag: (source: TabDragSource, event: ReactPointerEvent<HTMLElement>) => void;
  openTabMenu: (source: TabMenuSource, event: ReactMouseEvent<HTMLElement>) => Promise<void>;
  displayedPictureFor: ReturnType<typeof useSavedPanePictures>["displayedPictureFor"];
  pictureUrl: (image: Blob) => string;
  preparedPictureUrl: (image: Blob) => string | null;
  overviewPictureUrl: (image: Blob) => string;
  overviewPreparedPictureUrl: (image: Blob) => string | null;
}

export function useWorkspacePaneRenderers({
  active,
  overview,
  overviewZoom,
  fullScreenRequested,
  workspaceRef,
  focusedPaneIdRef,
  lifecycle,
  toolController,
  toolPanes,
  chatTabGroups,
  chatTabArrivals,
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
}: UseWorkspacePaneRenderersOptions) {
  const renderPane = useCallback(
    (pane: WorkspacePane, state: OnirigiriPaneRenderState) => {
      const chatGroup = chatTabGroupOf(chatTabGroups, pane.paneId);
      const withChatTabs = (content: ReactNode) => (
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
                  chatTabArrivals.has(pane.paneId)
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
      chatTabArrivals,
      chatTabGroups,
      closeChatPane,
      closeChatTab,
      closingToolPanes,
      focusSurfacePane,
      fullScreenRequested,
      heldDraftPaneIds,
      isPaneClosing,
      navigateAway,
      navigateFromTerminal,
      openTabMenu,
      releaseHeldDraft,
      selectPaneProject,
      sentDraftPaneIds,
      sentHeldDraftPaneIds,
      startChatInPane,
      startNewEmptyWorkspacePane,
      startTabDrag,
      surfaceToggles,
      togglePaneMaximized,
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
          chatTabArrivals.has(pane.paneId))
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
        inOverview && overviewZoom !== "auto" && pane.paneId !== focusedPaneIdRef.current;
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
      chatTabArrivals,
      displayedPictureFor,
      focusedPaneIdRef,
      heldDraftPaneIds,
      lifecycle,
      overviewPictureUrl,
      overviewPreparedPictureUrl,
      overviewZoom,
      pictureUrl,
      preparedPictureUrl,
      sentDraftPaneIds,
      workspaceRef,
    ],
  );

  return { renderPane, renderPanePlaceholder };
}
