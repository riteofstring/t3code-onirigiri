// @vitest-environment jsdom
import {
  createWorkspaceScene,
  serializeWorkspaceLayout,
  type OnirigiriPaneDefinition,
} from "@riteofstring/onirigiri";
import type { DesktopPreviewHostKey, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { matchesPreviewHostShortcut } from "../../../../packages/shared/src/previewHostKeyboard";
import type { BrowserSurfaceProjectionPolicy } from "@t3tools/web/src/browser/browserSurfaceProjection";
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { useWorkspaceFocusedThreadStore } from "@t3tools/web/src/workspaceFocusedThreadStore";
import type { WorkspacePaneDefinition } from "./useWorkspacePanes";
import { SpatialWorkspace } from "./SpatialWorkspace";
import { usePaneGroups } from "./usePaneGroups";
import {
  createPaneLifecycleStore,
  PaneLifecycleContext,
  type PaneLifecycleStore,
  usePaneMounted,
} from "./paneLifecycle";
import {
  placePaneInSplit,
  readPaneLayout,
  threadLayoutPositions,
  writePaneLayout,
} from "./workspaceLayout";
import {
  bindWorkspace,
  pictureLayoutChanged,
  savedPictures,
  stubWorkspaceFrames,
} from "./workspaceTestMocks";

type RouteLocation = { environmentId: string; threadId: string };
type NavigationEvent = { toLocation: RouteLocation };

const fixture = vi.hoisted(() => ({
  panes: [] as WorkspacePaneDefinition[],
  loaded: true,
  pendingOrder: null as OnirigiriPaneDefinition[] | null,
  routeListeners: new Set<(event: NavigationEvent) => void>(),
  navigate: vi.fn<(input: { params: RouteLocation }) => Promise<void>>(),
  browserProjection: null as BrowserSurfaceProjectionPolicy | null,
  addEmpty: vi.fn(),
  newThread: vi.fn(),
  setGroup: vi.fn(),
  readLocalApi: vi.fn(),
  threadRenders: [] as string[],
  shells: [] as {
    environmentId: string;
    id: string;
    projectId: string;
    group?: { id: string; name: string };
    archivedAt: null;
    updatedAt: string;
  }[],
  lifecycle: null as PaneLifecycleStore | null,
}));

vi.mock("@tanstack/react-router", () => {
  const router = {
    navigate: fixture.navigate,
    matchRoutes: (location: RouteLocation) => [
      { routeId: "/_chat/$environmentId/$threadId", params: location },
    ],
    subscribe: (_event: string, listener: (event: NavigationEvent) => void) => {
      fixture.routeListeners.add(listener);
      return () => fixture.routeListeners.delete(listener);
    },
  };
  return { useRouter: () => router };
});
vi.mock("@t3tools/web/src/state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("@t3tools/web/src/state/use-orchestration-command", () => ({
  useOrchestrationCommand: () => fixture.setGroup,
  threadTriagePermitted: () => true,
}));
vi.mock("./useWorkspacePanes", () => ({
  useWorkspacePanes: () => {
    if (!fixture.loaded) return null;
    const current = fixture.panes;
    if (fixture.pendingOrder) {
      fixture.panes = fixture.pendingOrder;
      fixture.pendingOrder = null;
    }
    return current;
  },
  threadPaneId: (environmentId: string, threadId: string) => `thread:${environmentId}:${threadId}`,
}));
vi.mock("./useToolPanes", () => {
  const tools = {
    toolPanes: [],
    getPanes: () => tools.toolPanes,
    addEmpty: fixture.addEmpty,
    choose: vi.fn(),
    remove: vi.fn(),
    setOpensAsTabs: vi.fn(),
  };
  return { useToolPanes: () => tools };
});
vi.mock("./SpatialSurfaceProvider", async () => (await import("./workspaceTestMocks")).controller);
vi.mock("./useSavedPanePictures", async () => (await import("./workspaceTestMocks")).savedPictures);
vi.mock("./ToolPaneView", () => ({ ToolPaneView: () => null }));
vi.mock("./SpatialSurfaceHost", () => ({
  SpatialSurfaceHost: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@t3tools/web/src/state/preview", () => ({ previewEnvironment: { close: {} } }));
vi.mock("@t3tools/web/src/previewStateStore", () => ({ readThreadPreviewState: vi.fn() }));
vi.mock("@t3tools/web/src/components/preview/closePreviewSession", () => ({
  closePreviewSession: vi.fn(),
}));
vi.mock("@t3tools/web/src/components/ChatView.logic", () => ({
  agentControlledBrowserCloseConfirmation: vi.fn(),
}));
vi.mock("@t3tools/web/src/components/pullRequest/LinkPullRequestDialog", () => ({
  LinkPullRequestDialogHost: () => null,
}));
vi.mock("@t3tools/web/src/localApi", () => ({ readLocalApi: fixture.readLocalApi }));
vi.mock("./SavedPanePicture", () => ({ SavedPanePicture: () => null }));
vi.mock("./ThreadCard", () => ({
  PaneLoading: () => null,
  ThreadCard: () => null,
}));
vi.mock("./DraftPane", () => ({
  DraftPane: ({ paneId, onAddPane }: { paneId: string; onAddPane: (paneId: string) => void }) => (
    <button onClick={() => onAddPane(paneId)}>Add beside draft</button>
  ),
}));
vi.mock("@t3tools/web/src/state/entities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@t3tools/web/src/state/entities")>()),
  readEnvironmentThreadGroupsEnabled: () => true,
  readThreadShells: () => fixture.shells,
  useVisibleThreadShells: () => fixture.shells,
  readThreadShell: (ref: { environmentId: string; threadId: string }) =>
    fixture.shells.find(
      (thread) => thread.id === ref.threadId && thread.environmentId === ref.environmentId,
    ),
}));
vi.mock("@t3tools/web/src/hooks/useHandleNewThread", () => {
  return { useNewThreadHandler: () => fixture.newThread };
});
vi.mock("./ThreadPane", async () => {
  const { createContext, use } = await import("react");
  const { useOnirigiriPaneContentReady } = await import("@riteofstring/onirigiri");
  const { PaneLifecycleContext, usePaneMounted } = await import("./paneLifecycle");
  const { BrowserSurfaceProjectionContext } =
    await import("@t3tools/web/src/browser/browserSurfaceProjection");
  return {
    SpatialWorkspaceActiveContext: createContext(true),
    ThreadPane: ({
      thread,
      paneId,
      visible,
      onAddPane,
      onToggleMaximized,
    }: {
      thread: { threadId: string };
      paneId: string;
      visible: boolean;
      onAddPane: (paneId: string) => void;
      onToggleMaximized: (paneId: string) => void;
    }) => {
      fixture.threadRenders.push(thread.threadId);
      fixture.lifecycle = use(PaneLifecycleContext);
      fixture.browserProjection = use(BrowserSurfaceProjectionContext);
      const mounted = usePaneMounted(paneId, visible);
      useOnirigiriPaneContentReady(mounted);
      return (
        <div data-browser-keyboard-slot>
          <button onClick={() => onAddPane(paneId)}>Add beside {thread.threadId}</button>
          <button onClick={() => onToggleMaximized(paneId)}>Maximize {thread.threadId}</button>
          {mounted ? <textarea aria-label="Thread composer" data-thread={thread.threadId} /> : null}
        </div>
      );
    },
  };
});

let host: HTMLDivElement;
let root: Root;

function pane(threadId: string, row: number, column: number): OnirigiriPaneDefinition {
  return {
    paneId: `thread:e:${threadId}`,
    surfaceKind: "thread",
    title: threadId,
    planeIndex: row,
    slotIndex: column,
    data: { environmentId: "e", threadId },
  };
}

async function render(threadId = "origin", strict = false) {
  const view = (
    <SpatialWorkspace
      active
      target={{
        kind: "server",
        threadRef: { environmentId: "e" as EnvironmentId, threadId: threadId as ThreadId },
      }}
    />
  );
  await act(() => root.render(strict ? <StrictMode>{view}</StrictMode> : view));
}

function workspace() {
  return host.querySelector<HTMLElement>('[aria-label="Onirigiri for T3 Code"]')!;
}

function status() {
  return host.querySelector('[data-onirigiri-slot="status"]')!.textContent;
}

function rowHeight() {
  return document.querySelector<HTMLInputElement>('input[aria-label="Row height in pixels"]')!;
}

function manualSize() {
  return host.querySelector<HTMLButtonElement>('[aria-label="Pane size mode"] button')!;
}

async function openRows() {
  if (host.querySelector(".spatial-settings")) return;
  await act(() =>
    host.querySelector<HTMLButtonElement>('[aria-label="Workspace settings"]')!.click(),
  );
}

function paneHeights() {
  return [...host.querySelectorAll<HTMLElement>('[data-onirigiri-slot="pane"]')].map((element) =>
    Number.parseFloat(element.style.height),
  );
}

function focusedPaneHeight() {
  return Number.parseFloat(
    host.querySelector<HTMLElement>('[data-onirigiri-slot="pane"][data-focused="true"]')!.style
      .height,
  );
}

function setViewport(width: number, height: number) {
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({
    width,
    height,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    toJSON: () => ({}),
  });
  Object.assign(savedPictures.useSavedPanePictures().stageViewport, { width, height });
}

async function changeHeight(value: string) {
  await openRows();
  await act(() => {
    const input = rowHeight();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => vi.advanceTimersByTime(120));
}

async function key(key: string, ctrlKey = false) {
  const event = new KeyboardEvent("keydown", {
    key,
    code: key.startsWith("Arrow") ? key : `Key${key.toUpperCase()}`,
    altKey: true,
    ctrlKey,
    bubbles: true,
    cancelable: true,
  });
  await act(() => workspace().dispatchEvent(event));
  await act(() => vi.advanceTimersByTime(120));
  return event;
}

async function explicitRoute(threadId: string) {
  await act(() => {
    for (const listener of fixture.routeListeners) {
      listener({ toLocation: { environmentId: "e", threadId } });
    }
  });
  await render(threadId);
  await act(() => vi.advanceTimersByTime(120));
}

beforeEach(() => {
  stubWorkspaceFrames();
  Object.defineProperty(HTMLElement.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
    writable: true,
  });
  Object.assign(savedPictures.useSavedPanePictures().stageViewport, { width: 1200, height: 900 });
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("IntersectionObserver", ResizeObserver);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 1200,
    height: 900,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1200,
    bottom: 900,
    toJSON: () => ({}),
  });
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 2), pane("lower", 2, 0)];
  fixture.loaded = true;
  fixture.pendingOrder = null;
  bindWorkspace.mockReset();
  fixture.navigate.mockReset();
  fixture.navigate.mockResolvedValue(undefined);
  pictureLayoutChanged.mockClear();
  fixture.browserProjection = null;
  fixture.addEmpty.mockReset();
  fixture.newThread.mockReset();
  fixture.setGroup.mockReset().mockResolvedValue({ _tag: "Success" });
  fixture.shells = [];
  fixture.threadRenders = [];
  fixture.lifecycle = null;
  localStorage.clear();
  window.history.replaceState(null, "", "/?layout=freeform");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("aligns the focused pane to the workspace width until a manual shortcut overrides it", async () => {
  localStorage.setItem("onirigiri-t3:focus-placement", "nearest");
  setViewport(1599, 900);
  await render();
  const stage = workspace();
  expect(stage.dataset.focusAnchor).toBe("start");
  setViewport(1600, 900);
  await render();
  expect(workspace()).toBe(stage);
  expect(stage.dataset.focusAnchor).toBe("center");
  setViewport(1280, 900);
  await render();
  expect(stage.dataset.focusAnchor).toBe("start");
  expect(localStorage.getItem("onirigiri-t3:focus-anchor")).toBeNull();

  await key("c");
  expect(stage.dataset.focusAnchor).toBe("center");
  expect(localStorage.getItem("onirigiri-t3:focus-anchor")).toBe("center");
  expect(localStorage.getItem("onirigiri-t3:focus-placement")).toBe("anchor");
  setViewport(1920, 1080);
  await render();
  setViewport(1366, 768);
  await render();
  expect(stage.dataset.focusAnchor).toBe("center");
  setViewport(1920, 1080);
  await render();
  await key("c");
  expect(stage.dataset.focusAnchor).toBe("start");
  expect(localStorage.getItem("onirigiri-t3:focus-anchor")).toBe("start");
});

it("keeps every chat mounted through navigation and overview in all-live builds", async () => {
  vi.stubEnv("MODE", "all-live");
  fixture.panes = Array.from({ length: 40 }, (_, index) => pane(`live-${index}`, 0, index));
  await render("live-0");
  const composers = [
    ...host.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="Thread composer"]'),
  ];
  expect(composers).toHaveLength(40);
  await key("ArrowRight");
  expect(status()).toContain("live-1");
  await key("o");
  expect(workspace().dataset.presentationMode).toBe("overview");
  expect([...host.querySelectorAll('textarea[aria-label="Thread composer"]')]).toEqual(composers);
  await key("o");
  expect(workspace().dataset.presentationMode).toBe("normal");
  expect([...host.querySelectorAll('textarea[aria-label="Thread composer"]')]).toEqual(composers);
});

function VisiblePane({ paneId }: { paneId: string }) {
  return <span>{usePaneMounted(paneId, true) ? "live" : "unmounted"}</span>;
}

it("releases visibility when its React owner leaves before layout membership changes", async () => {
  const panes = Array.from({ length: 40 }, (_, slot) => ({ paneId: `p${slot}`, plane: 0, slot }));
  const store = createPaneLifecycleStore(panes, "p0");
  store.setPictures(() => true);
  try {
    await act(() =>
      root.render(
        <PaneLifecycleContext value={store}>
          {panes.slice(1, 15).map((pane) => (
            <VisiblePane key={pane.paneId} paneId={pane.paneId} />
          ))}
        </PaneLifecycleContext>,
      ),
    );
    await act(() => root.render(<PaneLifecycleContext value={store} />));
    for (let i = 15; i < 40; i++) store.setFocus(`p${i}`);
    vi.advanceTimersByTime(501);
    expect(panes.filter((pane) => store.isMounted(pane.paneId)).map((pane) => pane.paneId)).toEqual(
      panes.slice(30).map((pane) => pane.paneId),
    );
  } finally {
    store.dispose();
  }
});

async function exerciseLifecycle(store: PaneLifecycleStore) {
  const origin = "thread:e:origin";
  const destination = "thread:e:right";
  const unregister = [origin, destination].map((paneId) =>
    store.registerChat(paneId, { blocksRemoval: () => false, prepareRemoval: () => {} }),
  );
  const navigation = bindWorkspace.mock.calls.at(-1)![0]!;
  try {
    await act(() => {
      store.setPictures(() => true);
      navigation.focusPane(destination);
    });
    await act(() => vi.advanceTimersByTime(64));
    expect(store.isMounted(origin)).toBe(true);
    await act(() => vi.advanceTimersByTime(1000));
    expect(store.isMounted(destination)).toBe(true);
    await act(() => store.composerReady(destination));
    await act(() => vi.advanceTimersByTime(64));
    expect(store.timelineDeferred(destination)).toBe(false);
    await act(() => navigation.focusPane(origin));
    await act(() => vi.advanceTimersByTime(1000));
    expect(store.isMounted(origin)).toBe(true);
    expect(host.querySelector('textarea[data-thread="origin"]')).not.toBeNull();
  } finally {
    for (const release of unregister) release();
  }
}

it.each([true, false])(
  "keeps lifecycle ownership through Strict Mode with initial readiness %s",
  async (ready) => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
    fixture.loaded = ready;
    await render("origin", true);
    if (!ready) {
      expect(fixture.lifecycle).toBeNull();
      fixture.loaded = true;
      await render("origin", true);
    }
    const store = fixture.lifecycle!;
    await exerciseLifecycle(store);
    await changeHeight("420");
    await act(() =>
      document
        .querySelector<HTMLButtonElement>('.spatial-settings button[aria-label="Close"]')!
        .click(),
    );
    expect(fixture.lifecycle).toBe(store);
    await render("right", true);
    expect(fixture.lifecycle).toBe(store);
    await render("origin", true);
    await openRows();
    await act(() => {
      [...host.querySelectorAll<HTMLButtonElement>(".spatial-settings button")]
        .find((b) => b.textContent?.trim() === "Strip")!
        .click();
    });
    expect(fixture.lifecycle).not.toBe(store);
    await exerciseLifecycle(fixture.lifecycle!);
  },
);

it("applies row height to manually sized rows without changing widths or selection", async () => {
  const { scene, cursor } = createWorkspaceScene({ id: "onirigiri-t3", panes: fixture.panes });
  const layout = serializeWorkspaceLayout(scene, cursor);
  const pinned = {
    ...layout,
    columns: layout.columns.map((column, index) => ({
      ...column,
      widthSpec: { unit: "px" as const, value: 520 + index * 40 },
      cells: column.cells.map((cell) => ({ ...cell, heightPx: 500 })),
    })),
  };
  writePaneLayout("freeform", pinned);
  await render("right");
  expect(paneHeights()).toEqual([500, 500, 500]);
  const widths = pinned.columns.map((column) => column.widthSpec);
  expect(status()).toContain("right");

  await changeHeight("420");
  expect(paneHeights()).toEqual([420, 420, 420]);
  await changeHeight(rowHeight().max);
  const maximum = Number(rowHeight().max);
  expect(paneHeights()).toEqual([maximum, maximum, maximum]);
  await changeHeight("420");
  expect(paneHeights()).toEqual([420, 420, 420]);
  expect(status()).toContain("right");

  await act(() => root.unmount());
  root = createRoot(host);
  await render("right");
  expect(paneHeights()).toEqual([420, 420, 420]);
  expect(readPaneLayout("freeform")!.columns.map((column) => column.widthSpec)).toEqual(widths);
});

it.each([
  { width: 3840, height: 2160, cap: undefined },
  { width: 3840, height: 2160, cap: 880 },
  { width: 3840, height: 2160, cap: 0 },
  { width: 2000, height: 1191, cap: 880 },
])(
  "ignores the height cap only in full screen at $width × $height with cap $cap",
  async ({ width, height, cap }) => {
    setViewport(width, height);
    localStorage.setItem(
      "onirigiri-t3:workspace-preferences",
      JSON.stringify({
        rowHeight: "viewport",
        ...(cap === undefined ? {} : { maxRowHeight: cap }),
      }),
    );
    const limitedHeight = Math.min((cap ?? 1200) || height, height - 20);
    const toggleFullScreen = async () => {
      await openRows();
      await act(() => {
        const full = host.querySelector<HTMLButtonElement>('[aria-label="Full screen panes"]')!;
        (full.getAttribute("aria-pressed") === "true" ? manualSize() : full).click();
      });
      await act(() => vi.advanceTimersByTime(120));
    };
    await render("right");
    expect(paneHeights()).toEqual([limitedHeight, limitedHeight, limitedHeight]);
    await toggleFullScreen();
    expect(focusedPaneHeight()).toBe(height);
    expect(status()).toContain("right");

    await act(() => root.unmount());
    root = createRoot(host);
    await render("right");
    await act(() => vi.advanceTimersByTime(120));
    expect(focusedPaneHeight()).toBe(height);
    await openRows();
    for (const label of ["Strip", "2D"]) {
      await act(() => {
        [...host.querySelectorAll<HTMLButtonElement>(".spatial-settings button")]
          .find((b) => b.textContent?.trim() === label)!
          .click();
      });
      await act(() => vi.advanceTimersByTime(120));
      expect(focusedPaneHeight()).toBe(height);
      expect(status()).toContain("right");
    }
    await toggleFullScreen();
    expect(paneHeights()).toEqual([limitedHeight, limitedHeight, limitedHeight]);
    expect(status()).toContain("right");
    expect(
      JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!).maxRowHeight,
    ).toBe(cap ?? 1200);
  },
);

it("restores the height cap at the fullscreen exit geometry swap", async () => {
  setViewport(3840, 2160);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    JSON.stringify({ maximizeAll: true, maxRowHeight: 880 }),
  );
  await render("right");
  expect(focusedPaneHeight()).toBe(2160);
  const border = host.querySelector<HTMLElement>(".spatial-full-screen-border")!;
  border.getAnimations = () => [];
  for (const element of [border, ...border.children]) {
    Object.defineProperty(element, "animate", {
      value: () => ({ finished: Promise.resolve() }),
    });
  }
  await openRows();
  await act(() => manualSize().click());
  expect(host.querySelector('[data-spatial-full-screen-transition="out"]')).not.toBeNull();
  await act(() => vi.advanceTimersByTime(119));
  expect(focusedPaneHeight()).toBe(2160);
  await act(() => vi.advanceTimersByTime(1));
  expect(host.querySelector('[data-spatial-full-screen-transition="swap"]')).not.toBeNull();
  expect(paneHeights()).toEqual([880, 880, 880]);
  expect(status()).toContain("right");
});

it("restores the saved row height when returning to manual sizing", async () => {
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    JSON.stringify({
      rowHeight: 420,
      maximizeAll: true,
    }),
  );
  await render();
  await openRows();
  expect(rowHeight()).toBeNull();
  await act(() => vi.advanceTimersByTime(120));
  expect(paneHeights().every((height) => height > 420)).toBe(true);
  await act(() => manualSize().click());
  await act(() => vi.advanceTimersByTime(120));
  expect(paneHeights()).toEqual([420, 420, 420]);
  expect(host.querySelector('[aria-label="Full screen panes"]')!.getAttribute("aria-pressed")).toBe(
    "false",
  );
  await changeHeight(rowHeight().max);
  const maximum = Number(rowHeight().max);
  expect(paneHeights()).toEqual([maximum, maximum, maximum]);
});

it.each(["pictures", "all-live"])(
  "delivers global surface focus only after the initial workspace and route are ready in %s builds",
  async (mode) => {
    if (mode === "all-live") vi.stubEnv("MODE", "all-live");
    fixture.loaded = false;
    bindWorkspace.mockImplementation((target) => target?.focusPane("thread:e:right"));
    await render();
    expect(bindWorkspace).not.toHaveBeenCalled();
    fixture.loaded = true;
    await render();
    await act(() => vi.advanceTimersByTime(120));
    expect(status()).toContain("right");
    expect(status()).not.toContain("origin");
  },
);

it("mounts a distant pane on arrival from overview without retaining it offscreen", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("distant", 0, 20)];
  await render();
  await key("o");
  expect(workspace().dataset.presentationMode).toBe("overview");
  const neighbor = host.querySelector<HTMLElement>('[data-onirigiri-pane-id="thread:e:distant"]')!;
  expect(neighbor.dataset.visible).toBe("false");
  expect(neighbor.querySelector("textarea")).toBeNull();

  await act(() => vi.advanceTimersByTime(4000));
  expect(neighbor.querySelector("textarea")).toBeNull();
  expect(neighbor.dataset.visible).toBe("false");
  expect(workspace().dataset.presentationMode).toBe("overview");
  expect(status()).toContain("origin");

  await explicitRoute("distant");
  await act(() => vi.runOnlyPendingTimers());
  expect(workspace().dataset.presentationMode).toBe("normal");
  expect(status()).toContain("distant");
  expect(neighbor.dataset.visible).toBe("true");
  expect(neighbor.querySelector("textarea")).not.toBeNull();
  expect(
    neighbor
      .querySelector('[data-onirigiri-slot="pane-live-content"]')
      ?.getAttribute("aria-hidden"),
  ).toBe("false");
});

it("keeps mounted chat content stable across a shell refresh and uses the clicked pane's owner", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  await act(() => vi.advanceTimersByTime(120));
  expect(fixture.threadRenders).toContain("origin");
  fixture.threadRenders = [];

  fixture.panes = fixture.panes.map((pane) => ({
    ...pane,
    data: { ...(pane.data as { environmentId: string; threadId: string }) },
  }));
  await render();
  expect(fixture.threadRenders).toEqual([]);

  expect(status()).toContain("origin");
  const addToRight = Array.from(host.querySelectorAll("button")).find(
    (button) => button.textContent === "Add beside right",
  );
  expect(addToRight).toBeDefined();
  await act(() => addToRight!.click());
  expect(fixture.addEmpty).toHaveBeenCalledExactlyOnceWith(
    { environmentId: "e", threadId: "right" },
    null,
  );
  fixture.addEmpty.mockClear();

  fixture.panes = [...fixture.panes, pane("new", 0, 2)];
  await render();
  await explicitRoute("new");
  const add = Array.from(host.querySelectorAll("button")).find(
    (button) => button.textContent === "Add beside new",
  );
  expect(add).toBeDefined();
  await act(() => add!.click());
  expect(fixture.addEmpty).toHaveBeenCalledExactlyOnceWith(
    { environmentId: "e", threadId: "new" },
    null,
  );
});

it("releases the pointer press it sends to focus a browser pane", async () => {
  fixture.panes = [pane("origin", 0, 0)];
  await render();
  const slot = host.querySelector<HTMLElement>(
    '[data-onirigiri-pane-id="thread:e:origin"] [data-browser-keyboard-slot]',
  )!;
  const seen: string[] = [];
  const record = (event: Event) => seen.push(event.type);
  window.addEventListener("pointerdown", record, true);
  window.addEventListener("pointerup", record, true);
  await act(() => fixture.browserProjection!.focus!(slot));
  window.removeEventListener("pointerdown", record, true);
  window.removeEventListener("pointerup", record, true);
  expect(seen).toEqual(["pointerdown", "pointerup"]);
});

it("routes guest keys through the engine and returns keyboard focus to the destination pane", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  await act(() => vi.advanceTimersByTime(120));
  const slot = host.querySelector<HTMLElement>(
    '[data-onirigiri-pane-id="thread:e:origin"] [data-browser-keyboard-slot]',
  )!;
  const guest = document.createElement("button");
  host.append(guest);
  guest.focus();
  const input = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    code: "ArrowRight",
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => fixture.browserProjection!.keyboard!.keyDown(slot, input));
  await act(() => vi.advanceTimersByTime(120));
  expect(input.defaultPrevented).toBe(true);
  expect(status()).toContain("right");
  expect((document.activeElement as HTMLElement).dataset.onirigiriPaneId).toBe("thread:e:right");

  const stale = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    code: "ArrowRight",
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => fixture.browserProjection!.keyboard!.keyDown(slot, stale));
  expect(stale.defaultPrevented).toBe(false);
  const back = new KeyboardEvent("keydown", {
    key: "ArrowLeft",
    code: "ArrowLeft",
    altKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => document.activeElement!.dispatchEvent(back));
  await act(() => vi.advanceTimersByTime(120));
  expect(back.defaultPrevented).toBe(true);
  expect(status()).toContain("origin");
  expect((document.activeElement as HTMLElement).dataset.onirigiriPaneId).toBe("thread:e:origin");
});

it("preserves Shift+Option navigation from an editing browser guest", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  const slot = host.querySelector<HTMLElement>(
    '[data-onirigiri-pane-id="thread:e:origin"] [data-browser-keyboard-slot]',
  )!;
  const input: DesktopPreviewHostKey = {
    key: "ArrowRight",
    code: "ArrowRight",
    altKey: true,
    ctrlKey: false,
    metaKey: false,
    shiftKey: true,
    repeat: false,
    isComposing: false,
    keyCode: 0,
    altGraph: false,
    editing: true,
  };
  expect(
    matchesPreviewHostShortcut(input, fixture.browserProjection!.keyboard!.shortcuts, "MacIntel"),
  ).toBe(true);
  const event = new KeyboardEvent("keydown", { ...input, bubbles: true, cancelable: true });
  await act(() => fixture.browserProjection!.keyboard!.keyDown(slot, event));
  await act(() => vi.advanceTimersByTime(120));
  expect(event.defaultPrevented).toBe(true);
  expect(status()).toContain("right");
});

it("admits exactly the configured engine chords, including editable targets and macOS Option keys", async () => {
  await render();
  const shortcuts = fixture.browserProjection!.keyboard!.shortcuts;
  const platform = vi.spyOn(window.navigator, "platform", "get");
  for (const name of ["Linux", "MacIntel"]) {
    platform.mockReturnValue(name);
    for (const editing of [false, true]) {
      const inputs: DesktopPreviewHostKey[] = shortcuts.map((shortcut) => ({
        ...shortcut,
        code: shortcut.key.length === 1 ? `Key${shortcut.key.toUpperCase()}` : shortcut.key,
        key: name === "MacIntel" && shortcut.key === "o" ? "ø" : shortcut.key,
        repeat: false,
        isComposing: false,
        keyCode: 0,
        altGraph: false,
        editing,
      }));
      const arrow = inputs.find((input) => input.key === "ArrowRight")!;
      inputs.push(
        { ...arrow, isComposing: true },
        { ...arrow, keyCode: 229 },
        { ...arrow, altGraph: true },
        { ...arrow, shiftKey: true },
        { ...arrow, metaKey: true },
        { ...arrow, altKey: false },
      );
      for (const input of inputs) {
        const event = new KeyboardEvent("keydown", {
          ...input,
          modifierAltGraph: input.altGraph,
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperty(event, "keyCode", { value: input.keyCode });
        const target = editing ? host.querySelector("textarea")! : workspace();
        await act(() => target.dispatchEvent(event));
        if (input.altGraph && name === "MacIntel") {
          expect(matchesPreviewHostShortcut(input, shortcuts, name)).toBe(false);
          expect(event.defaultPrevented).toBe(!editing);
          continue;
        }
        expect(
          matchesPreviewHostShortcut(
            input,
            shortcuts.map((binding) =>
              binding.shiftKey && binding.key.startsWith("Arrow")
                ? { ...binding, whileEditing: false }
                : binding,
            ),
            name,
          ),
          `${name}: ${JSON.stringify(input)}`,
        ).toBe(event.defaultPrevented);
      }
    }
  }
});

it("stays on the emptied cell when a focused tool closes through its content", async () => {
  fixture.panes = [
    pane("origin", 0, 0),
    {
      paneId: "tool-owned",
      title: "Owned terminal",
      surfaceKind: "terminal",
      planeIndex: 0,
      slotIndex: 1,
      data: {
        paneId: "tool-owned",
        kind: "terminal",
        environmentId: "e",
        threadId: "origin",
        terminalId: "pane-test",
      },
    },
    pane("right", 0, 2),
  ];
  await render();
  await key("ArrowRight");
  expect(status()).toContain("Owned terminal");
  fixture.panes = fixture.panes.filter((pane) => pane.paneId !== "tool-owned");
  await render();
  await act(() => vi.advanceTimersByTime(120));
  expect(status()).toContain("Empty cell");
});

it("returns to a focused tool pane after a reload whose route names its chat", async () => {
  fixture.panes = [
    pane("origin", 0, 0),
    {
      paneId: "tool-owned",
      title: "Owned terminal",
      surfaceKind: "terminal",
      planeIndex: 0,
      slotIndex: 1,
      data: {
        paneId: "tool-owned",
        kind: "terminal",
        environmentId: "e",
        threadId: "origin",
        terminalId: "pane-test",
      },
    },
    pane("right", 0, 2),
  ];
  await render();
  await key("ArrowRight");
  expect(status()).toContain("Owned terminal");
  await act(() => vi.advanceTimersByTime(1000));
  await act(() => root.unmount());
  root = createRoot(host);
  await render("origin");
  expect(status()).toContain("Owned terminal");
});

it("adds a pane beside a draft, owned by the latest thread of the draft's project", async () => {
  fixture.shells = [
    { environmentId: "e", id: "older", projectId: "p", archivedAt: null, updatedAt: "2026-01-01" },
    { environmentId: "e", id: "newer", projectId: "p", archivedAt: null, updatedAt: "2026-02-01" },
    { environmentId: "e", id: "other", projectId: "q", archivedAt: null, updatedAt: "2026-03-01" },
  ];
  fixture.panes = [
    pane("origin", 0, 0),
    {
      paneId: "draft:e:d1",
      surfaceKind: "draft",
      title: "New thread",
      planeIndex: 0,
      slotIndex: 1,
      data: { draftId: "d1", environmentId: "e", projectId: "p", threadId: "unsent" },
    },
  ];
  await render();
  const add = Array.from(host.querySelectorAll("button")).find(
    (button) => button.textContent === "Add beside draft",
  );
  expect(add).toBeDefined();
  await act(() => add!.click());
  expect(fixture.addEmpty).toHaveBeenCalledExactlyOnceWith(
    { environmentId: "e", threadId: "newer" },
    null,
  );
});

it("turns on full screen panes from a pane's maximize button, focused on that pane", async () => {
  await render("right");
  await openRows();
  const fullScreen = () =>
    host.querySelector<HTMLButtonElement>('[aria-label="Full screen panes"]')!;
  const button = (label: string) =>
    Array.from(host.querySelectorAll("button")).find(
      (candidate) => candidate.textContent === label,
    )!;
  await act(() => button("Maximize origin").click());
  await act(() => vi.advanceTimersByTime(400));
  expect(fullScreen().getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector<HTMLElement>(".spatial-workspace")!.dataset.spatialMaximized).toBe(
    "false",
  );
  expect(status()).toContain("origin");
  await act(() => button("Maximize origin").click());
  await act(() => vi.advanceTimersByTime(400));
  expect(fullScreen().getAttribute("aria-pressed")).toBe("false");
});

it("frames a maximized pane and restores nearest-edge preferences on exit", async () => {
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    JSON.stringify({ maximizeOnePane: true }),
  );
  localStorage.setItem("onirigiri-t3:focus-camera", "if-needed");
  localStorage.setItem("onirigiri-t3:focus-placement", "nearest");
  localStorage.setItem("onirigiri-t3:focus-anchor", "start");
  await render("right");
  const toggle = async () => {
    await act(() =>
      Array.from(host.querySelectorAll("button"))
        .find((item) => item.textContent === "Maximize right")!
        .click(),
    );
    await act(() => vi.advanceTimersByTime(200));
  };
  await toggle();
  expect(workspace().dataset.focusAnchor).toBe("center");
  await toggle();
  expect(workspace().dataset.focusAnchor).toBe("start");
  await openRows();
  const choice = Array.from(host.querySelectorAll("button")).find(
    (item) => item.textContent === "If needed",
  );
  expect(choice?.getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector('[aria-label="Focus position"]')).toBeNull();
});

it("switches a maximized pane to full screen instead of cancelling both", async () => {
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    JSON.stringify({ maximizeOnePane: true }),
  );
  await render("right");
  await openRows();
  const fullScreen = () =>
    host.querySelector<HTMLButtonElement>('[aria-label="Full screen panes"]')!;
  const button = (label: string) =>
    Array.from(host.querySelectorAll("button")).find(
      (candidate) => candidate.textContent === label,
    )!;
  await act(() => button("Maximize right").click());
  await act(() => vi.advanceTimersByTime(120));
  expect(host.querySelector<HTMLElement>(".spatial-workspace")!.dataset.spatialMaximized).toBe(
    "true",
  );
  await act(() => fullScreen().click());
  await act(() => vi.advanceTimersByTime(400));
  expect(fullScreen().getAttribute("aria-pressed")).toBe("true");
  await act(() => button("Maximize right").click());
  await act(() => vi.advanceTimersByTime(400));
  expect(fullScreen().getAttribute("aria-pressed")).toBe("false");
});

it("follows the route once when input arrives before the settle timer", async () => {
  await render();
  await key("ArrowRight");
  expect(status()).toContain("Empty cell.");
  expect(fixture.navigate).not.toHaveBeenCalled();
  await act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true })));
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/" });
  await act(() => vi.advanceTimersByTime(1000));
  expect(fixture.navigate).toHaveBeenCalledOnce();
});

it("visits empty cells within and beyond the pane bounds, leaving the chat route, without invalidating pane pictures", async () => {
  await render();
  const pictureUpdates = pictureLayoutChanged.mock.calls.length;
  expect((await key("ArrowRight")).defaultPrevented).toBe(true);
  expect(status()).toContain("Grid cell (1, 0), split 1: Empty cell.");
  await key("ArrowDown");
  expect(status()).toContain("Grid cell (1, 1), split 1: Empty cell.");
  await key("ArrowDown");
  await key("ArrowDown");
  expect(status()).toContain("Grid cell (1, 3), split 1: Empty cell.");
  await act(() => vi.advanceTimersByTime(1000));
  expect(readPaneLayout("freeform")?.cursor).toEqual({ column: 1, row: 3, split: 0 });
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/" });
  expect(pictureLayoutChanged).toHaveBeenCalledTimes(pictureUpdates);

  fixture.panes = [...fixture.panes, pane("new-project", 4, 0)];
  await render();
  expect(status()).toContain("Grid cell (1, 3), split 1: Empty cell.");
  await explicitRoute("right");
  expect(status()).toContain("right");
  expect(status()).not.toContain("Empty cell");
});

it("does not let a delayed route follow snap an empty cursor back to a pane", async () => {
  await render();
  await key("ArrowRight");
  await key("ArrowRight");
  expect(status()).toContain("right");
  await act(() => vi.advanceTimersByTime(500));
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({
    to: "/$environmentId/$threadId",
    params: { environmentId: "e", threadId: "right" },
  });
  await key("ArrowDown");
  expect(status()).toContain("Grid cell (2, 1), split 1: Empty cell.");
  await render("right");
  await act(() => vi.advanceTimersByTime(1000));
  expect(status()).toContain("Grid cell (2, 1), split 1: Empty cell.");
  await explicitRoute("origin");
  expect(status()).toContain("origin");
  expect(status()).not.toContain("Empty cell");
});

it("moves a pane to an empty row and negative column with Control+Alt, and restores it on reload", async () => {
  await render();
  await key("ArrowDown", true);
  await key("ArrowLeft", true);
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(threadLayoutPositions(readPaneLayout("freeform")!)).toContainEqual({
    paneId: "thread:e:origin",
    plane: 1,
    slot: -1,
  });
  await act(() => root.unmount());
  root = createRoot(host);
  await render();
  await key("ArrowRight");
  expect(status()).toContain("Grid cell (0, 1), split 1: Empty cell.");
});

it.each(["freeform", "strip"] as const)(
  "opens tools and empty panes beside a moved owner in %s",
  async (mode) => {
    window.history.replaceState(null, "", "/?layout=" + mode);
    const owner = pane("origin", 0, 0);
    const other = pane("right", 0, 1);
    fixture.panes = [owner, other];
    await render();
    const plane = mode === "strip" ? 0 : 1;
    if (plane) await key("ArrowDown", true);
    await key("ArrowLeft", true);
    await key("ArrowLeft", true);
    const tool = {
      paneId: "tool",
      title: "Files",
      surfaceKind: "surface",
      planeIndex: 0,
      slotIndex: 1,
      data: { environmentId: "e", threadId: "origin", kind: "surface", paneId: "tool" },
    };
    fixture.panes = [owner, tool, { ...other, slotIndex: 2 }];
    await render();
    const position = async (id: string) => {
      await act(() => window.dispatchEvent(new Event("pagehide")));
      return readPaneLayout(mode)!.columns.find((column) =>
        column.cells.some((cell) => cell.paneId === id),
      );
    };
    expect(await position("tool")).toMatchObject({ planeIndex: plane, slotIndex: -1 });
    fixture.addEmpty.mockReturnValue("empty");
    await command("KeyN");
    const empty = {
      ...tool,
      paneId: "empty",
      surfaceKind: "empty",
      data: { ...tool.data, kind: "empty", paneId: "empty" },
    };
    fixture.panes = [owner, empty, { ...tool, slotIndex: 2 }, { ...other, slotIndex: 3 }];
    await render();
    expect(await position("empty")).toMatchObject({ planeIndex: plane, slotIndex: -1 });
    expect(await position("tool")).toMatchObject({ planeIndex: plane, slotIndex: 0 });
    expect(await position(owner.paneId)).toMatchObject({ planeIndex: plane, slotIndex: -2 });
  },
);

it("keeps grouped Strip in sidebar order across keyboard moves and reload", async () => {
  window.history.replaceState(null, "", "/?layout=group-strip");
  fixture.panes = ["origin", "right", "last"].map((id, slot) => ({
    ...pane(id, 0, slot),
    laneGroup: { id: slot === 2 ? "b" : "a", name: "Design" },
  }));
  await render();
  await key("ArrowRight");
  expect((await key("ArrowRight", true)).defaultPrevented).toBe(true);
  expect(status()).toContain("Grid cell (1, 0), split 1: right");
  await command("BracketLeft");
  expect(readPaneLayout("group-strip")!.columns).toHaveLength(2);
  await command("BracketLeft");
  expect(readPaneLayout("group-strip")!.columns).toHaveLength(3);
  expect(status()).toContain("Grid cell (1, 0), split 1: right");
  await act(() => root.unmount());
  root = createRoot(host);
  await render();
  expect(status()).toContain("Grid cell (0, 0), split 1: origin");
  await key("ArrowRight");
  expect(status()).toContain("Grid cell (1, 0), split 1: right");
  await key("ArrowRight");
  expect(status()).toContain("Grid cell (2, 0), split 1: last");
  expect(fixture.setGroup).not.toHaveBeenCalled();
});

it("keeps Strip splits inside sidebar groups on pull, sidebar updates and reload", async () => {
  window.history.replaceState(null, "", "/?layout=group-strip");
  const group = { id: "g", name: "Work" };
  const a = { ...pane("origin", 0, 0), laneGroup: group };
  const b = { ...pane("right", 0, 1), laneGroup: group };
  fixture.panes = [a, b];
  await render();
  await command("BracketRight");
  expect(readPaneLayout("group-strip")!.columns).toHaveLength(1);
  const saved = readPaneLayout("group-strip")!;
  fixture.panes = [a, { ...b, laneGroup: null }];
  await render();
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(readPaneLayout("group-strip")!.columns).toHaveLength(2);
  await act(() => root.unmount());
  root = createRoot(host);
  writePaneLayout("group-strip", saved);
  await render();
  await command("BracketRight");
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(readPaneLayout("group-strip")!.columns).toHaveLength(2);
  expect(fixture.setGroup).not.toHaveBeenCalled();
});

it.each(["strip", "group-strip"] as const)(
  "visits gaps and positions beyond either end of %s without leaving its row",
  async (mode) => {
    window.history.replaceState(null, "", "/?layout=" + mode);
    fixture.panes = [pane("origin", 0, 0), pane("right", 0, 2)];
    await render();
    const pictureUpdates = pictureLayoutChanged.mock.calls.length;
    await key("ArrowRight");
    expect(status()).toContain("Grid cell (1, 0), split 1: Empty cell.");
    await act(() => vi.advanceTimersByTime(1000));
    expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/" });
    await key("ArrowRight");
    expect(status()).toContain("right");
    await key("ArrowRight");
    expect(status()).toContain("Grid cell (3, 0), split 1: Empty cell.");
    await key("ArrowDown");
    await key("ArrowUp");
    expect(status()).toContain("Grid cell (3, 0), split 1: Empty cell.");
    await key("ArrowLeft");
    expect(status()).toContain("right");
    await key("ArrowLeft");
    expect(status()).toContain("Grid cell (1, 0), split 1: Empty cell.");
    await key("ArrowLeft");
    expect(status()).toContain("origin");
    await key("ArrowLeft");
    expect(status()).toContain("Grid cell (-1, 0), split 1: Empty cell.");
    await act(() => window.dispatchEvent(new Event("pagehide")));
    expect(readPaneLayout(mode)?.cursor).toEqual({ column: -1, row: 0, split: 0 });
    expect(pictureLayoutChanged).toHaveBeenCalledTimes(pictureUpdates);
    await explicitRoute("right");
    expect(status()).toContain("right");
    expect(status()).not.toContain("Empty cell");
  },
);

async function command(code: string, shiftKey = false) {
  await act(() =>
    workspace().dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "",
        code,
        altKey: true,
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  await act(() => vi.advanceTimersByTime(300));
}

const columnsOf = () =>
  readPaneLayout("freeform")!
    .columns.filter((column) => column.planeIndex === 0)
    .map((column) => column.cells.map((cell) => cell.paneId?.replace("thread:e:", "")));

it("splits a new pane below, pulls panes into and out of columns, and cycles a column's width", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  fixture.addEmpty.mockReturnValue("thread:e:added");
  await command("KeyN", true);
  expect(fixture.addEmpty).toHaveBeenCalledExactlyOnceWith(
    { environmentId: "e", threadId: "origin" },
    null,
  );
  fixture.panes = [pane("origin", 0, 0), pane("added", 0, 1), pane("right", 0, 2)];
  await render();
  await act(() => vi.advanceTimersByTime(300));
  expect(columnsOf()).toEqual([["origin", "added"], ["right"]]);
  expect(status()).toContain("added");

  await command("BracketRight");
  expect(columnsOf()).toEqual([["origin"], ["added"], ["right"]]);
  await command("BracketLeft");
  expect(columnsOf()).toEqual([["origin", "added"], ["right"]]);

  const width = () =>
    readPaneLayout("freeform")!.columns.find((column) =>
      column.cells.some((cell) => cell.paneId === "thread:e:right"),
    )!.widthSpec;
  await key("ArrowRight");
  const before = width();
  await command("KeyR");
  expect(width()).not.toEqual(before);
  expect(width().unit).toBe("px");
});

it("applies sidebar order that arrives between catalog readiness and first workspace mount", async () => {
  window.history.replaceState(null, "", "/?layout=group-strip");
  fixture.loaded = false;
  await render();
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  fixture.pendingOrder = [pane("right", 0, 0), pane("origin", 0, 1)];
  fixture.loaded = true;
  await render();
  await act(() => vi.advanceTimersByTime(1000));
  expect(status()).toContain("Grid cell (1, 0), split 1: origin");
  await key("ArrowLeft");
  expect(status()).toContain("Grid cell (0, 0), split 1: right");
});

it.each(["pictures", "all-live"])(
  "previews the overview cursor in the sidebar without routing in %s",
  async (mode) => {
    if (mode === "all-live") vi.stubEnv("MODE", "all-live");
    fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1), pane("lower", 1, 1)];
    const keyOf = (id: string) =>
      scopedThreadKey(scopeThreadRef("e" as EnvironmentId, id as ThreadId));
    const sidebar = () => useWorkspaceFocusedThreadStore.getState();
    await render();
    await key("o");
    expect(sidebar().overviewRowKey).toBe(keyOf("origin"));
    await key("ArrowRight");
    expect(sidebar().overviewRowKey).toBe(keyOf("right"));
    await key("ArrowDown");
    await act(() => vi.advanceTimersByTime(1000));
    expect(sidebar().overviewRowKey).toBe(keyOf("lower"));
    expect(workspace().dataset.presentationMode).toBe("overview");
    expect(fixture.navigate).not.toHaveBeenCalled();
    await key("o");
    await act(() => vi.advanceTimersByTime(1000));
    expect(sidebar().overviewRowKey).toBeUndefined();
    expect(sidebar().focusedThreadKey).toBe(keyOf("lower"));
    expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({
      to: "/$environmentId/$threadId",
      params: { environmentId: "e", threadId: "lower" },
    });
  },
);

it("highlights tool owners and drafts and clears the overview highlight over gaps", async () => {
  fixture.panes = [
    pane("origin", 0, 0),
    {
      paneId: "tool-owned",
      title: "Terminal",
      surfaceKind: "terminal",
      planeIndex: 0,
      slotIndex: 1,
      data: {
        paneId: "tool-owned",
        kind: "terminal",
        environmentId: "e",
        threadId: "right",
        terminalId: "pane-test",
      },
    },
    {
      paneId: "draft:e:d1",
      surfaceKind: "draft",
      title: "New thread",
      planeIndex: 0,
      slotIndex: 2,
      data: { draftId: "d1", environmentId: "e", projectId: "p", threadId: "unsent" },
    },
    pane("right", 0, 4),
  ];
  const selected = () => useWorkspaceFocusedThreadStore.getState().overviewRowKey;
  await render();
  await key("o");
  await key("ArrowRight");
  expect(selected()).toBe(
    scopedThreadKey(scopeThreadRef("e" as EnvironmentId, "right" as ThreadId)),
  );
  await key("ArrowRight");
  expect(selected()).toBe("draft:d1");
  await key("ArrowRight");
  expect(selected()).toBeNull();
  await key("ArrowRight");
  expect(status()).toContain("right");
  expect(fixture.navigate).not.toHaveBeenCalled();
  await act(() => root.render(null));
  expect(selected()).toBeUndefined();
});

it.each(["thread", "draft"])(
  "starts a new tab in its %s's project and sidebar group",
  async (kind) => {
    const group = { id: "playlists", name: "Playlists" };
    fixture.shells = [
      {
        environmentId: "e",
        id: "origin",
        projectId: "music",
        group,
        updatedAt: "1",
        archivedAt: null,
      },
    ];
    const host = pane("origin", 0, 0);
    fixture.panes =
      kind === "thread"
        ? [host]
        : [
            {
              ...host,
              surfaceKind: "draft",
              data: {
                draftId: "d1",
                environmentId: "e",
                threadId: "origin",
                projectId: "music",
                group,
              },
            },
          ];
    await render();
    await command("KeyT");
    expect(fixture.newThread).toHaveBeenCalledExactlyOnceWith(
      { environmentId: "e", projectId: "music" },
      { fresh: true, group, onDraftCreated: expect.any(Function) },
    );
  },
);

it.each([
  ["group-rows", "ArrowDown", 1, 0],
  ["group-columns", "ArrowRight", 0, 1],
] as const)(
  "moves only the selected chat to the occupied group in %s",
  async (mode, arrow, row, slot) => {
    window.history.replaceState(null, "", "/?layout=" + mode);
    const first = { id: "g1", name: "Playlists" };
    const second = { id: "g2", name: "Playback" };
    fixture.shells = [first, second].map((group, i) => ({
      environmentId: "e",
      id: i ? "right" : "origin",
      group,
      projectId: i ? "other" : "music",
      archivedAt: null,
      updatedAt: "1",
    }));
    const a = { ...pane("origin", 0, 0), laneGroup: first };
    const b = { ...pane("right", row, slot), laneGroup: second };
    fixture.panes = [a, b];
    await render();
    await key("o");
    await key(arrow);
    expect(fixture.setGroup).not.toHaveBeenCalled();
    await key(row ? "ArrowUp" : "ArrowLeft");
    await key(arrow, true);
    expect(fixture.setGroup).toHaveBeenCalledTimes(1);
    expect(fixture.setGroup).toHaveBeenCalledWith({
      environmentId: "e",
      input: { threadId: "origin", group: second, expectedGroup: first },
    });
    fixture.panes = [
      { ...a, laneGroup: second },
      { ...b, planeIndex: slot, slotIndex: row },
    ];
    await render();
    await act(() => vi.advanceTimersByTime(500));
    expect(status()).toContain("Grid cell (0, 0), split 1: origin");
    expect(fixture.setGroup).toHaveBeenCalledTimes(1);
  },
);

it("moves a chat into an open spot in Ungrouped and restores the sidebar layout on failure", async () => {
  window.history.replaceState(null, "", "/?layout=group-rows");
  const group = { id: "g1", name: "Playlists" };
  fixture.shells = [
    { environmentId: "e", id: "origin", projectId: "p1", group, archivedAt: null, updatedAt: "1" },
  ];
  const a = { ...pane("origin", 0, 0), laneGroup: group };
  const b = { ...pane("right", 1, 1), laneGroup: null };
  fixture.panes = [a, b];
  fixture.setGroup.mockResolvedValue({ _tag: "Failure" });
  await render();
  await key("ArrowDown", true);
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "origin", group: null, expectedGroup: group },
  });
  await act(() => vi.advanceTimersByTime(500));
  expect(status()).toContain("Grid cell (0, 0), split 1: origin");
});

it.each(["group-rows", "group-columns"])(
  "labels each group once at a readable scale in %s overview",
  async (mode) => {
    window.history.replaceState(null, "", "/?layout=" + mode);
    const columns = mode === "group-columns";
    const first = { id: "a", name: "Playlists" };
    const second = { id: "b", name: "Playback" };
    const a = { ...pane("origin", 0, 0), laneGroup: first };
    const b = { ...pane("right", columns ? 1 : 0, columns ? 0 : 1), laneGroup: first };
    const c = { ...pane("lower", columns ? 0 : 1, columns ? 1 : 0), laneGroup: second };
    fixture.panes = [a, b, c];
    await render();
    const world = host.querySelector<HTMLElement>("[data-onirigiri-world-surface]")!;
    Object.defineProperty(world, "offsetWidth", { value: 2400 });
    let width = 1200;
    let offset = 0;
    const resizeCallbacks = new Set<ResizeObserverCallback>();
    const OriginalResizeObserver = globalThis.ResizeObserver;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        callback: ResizeObserverCallback;
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback;
          resizeCallbacks.add(callback);
        }
        observe() {}
        disconnect() {
          resizeCallbacks.delete(this.callback);
        }
        unobserve() {}
      },
    );
    try {
      vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
        this: HTMLElement,
      ) {
        const pane = fixture.panes.find((p) => p.paneId === this.dataset.onirigiriPaneId);
        if (!pane) return new DOMRect(0, 0, width, 900);
        const x = (pane.slotIndex ?? 0) * 210 + 150;
        const y = (pane.planeIndex ?? 0) * 310 + 50;
        return new DOMRect(x + offset, y + offset, 200, 300);
      });
      await key("o");
      await act(() => vi.advanceTimersByTime(1500));
      const syncInlineGeometry = () => {
        for (const el of world.querySelectorAll<HTMLElement>(
          ':scope > [data-onirigiri-slot="pane"]',
        )) {
          const pane = fixture.panes.find((p) => p.paneId === el.dataset.onirigiriPaneId);
          if (!pane) continue;
          const x = (pane.slotIndex ?? 0) * 210 + 150;
          const y = (pane.planeIndex ?? 0) * 310 + 50;
          el.style.transform = `translate3d(${x}px, ${y}px, 0px) scale(1)`;
          el.style.width = "200px";
          el.style.height = "300px";
        }
        world.style.transform = `translate3d(${offset}px, ${offset}px, 0px) scale(1)`;
      };
      await act(() => syncInlineGeometry());
      const labels = [...host.querySelectorAll<HTMLElement>(".spatial-group-label")];
      expect(labels.map((l) => l.textContent).sort()).toEqual(["Playback", "Playlists"]);
      await key(columns ? "ArrowRight" : "ArrowDown");
      await act(() => vi.advanceTimersByTime(500));
      await act(() => syncInlineGeometry());
      expect(
        labels.filter((label) => label.dataset.active === "true").map((label) => label.textContent),
      ).toEqual(["Playback"]);
      expect(world.contains(labels[0]!)).toBe(false);
      const positions = labels.map((label) => (columns ? label.style.left : label.style.top));
      expect(positions.sort()).toEqual(columns ? ["250px", "460px"] : ["200px", "510px"]);
      await act(() => {
        offset = 25;
        world.style.transform = "translate(25px, 25px)";
      });
      expect(labels.map((label) => (columns ? label.style.left : label.style.top)).sort()).toEqual(
        columns ? ["275px", "485px"] : ["225px", "535px"],
      );
      expect(labels.every((label) => label.isConnected && !label.hidden)).toBe(true);
      await act(() => {
        width = 390;
        offset = 0;
        for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
        world.style.transform = "translate(0px, 0px)";
      });
      const visibleNames = () =>
        labels.filter((label) => !label.hidden).map((label) => label.textContent);
      expect(visibleNames().sort()).toEqual(columns ? ["Playback", "Playlists"] : ["Playback"]);
      if (!columns) {
        await key("ArrowUp");
        await act(() => vi.advanceTimersByTime(500));
        expect(visibleNames()).toEqual(["Playlists"]);
      }
      await key("o");
      await act(() => vi.advanceTimersByTime(1500));
      expect(host.querySelector(".spatial-group-labels")).toBeNull();
    } finally {
      vi.stubGlobal("ResizeObserver", OriginalResizeObserver);
    }
  },
);

it("moves up into the previous group and follows the conversation after sidebar reconciliation", async () => {
  window.history.replaceState(null, "", "/?layout=group-rows");
  const above = { id: "g1", name: "Playlists" };
  const below = { id: "g2", name: "Playback" };
  fixture.shells = [
    {
      environmentId: "e",
      id: "origin",
      projectId: "music",
      group: below,
      archivedAt: null,
      updatedAt: "1",
    },
  ];
  const a = { ...pane("right", 0, 0), laneGroup: above };
  const b = { ...pane("origin", 1, 0), laneGroup: below };
  const c = { ...pane("lower", 1, 1), laneGroup: below };
  fixture.panes = [a, b, c];
  await render();
  await key("ArrowUp", true);
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "origin", group: above, expectedGroup: below },
  });
  fixture.panes = [
    a,
    { ...b, planeIndex: 0, slotIndex: 1, laneGroup: above },
    { ...c, slotIndex: 0 },
  ];
  await render();
  await act(() => vi.advanceTimersByTime(600));
  expect(status()).toContain("Grid cell (1, 0), split 1: origin");
  await key("ArrowUp", true);
  expect(fixture.setGroup).toHaveBeenCalledTimes(1);
});

it("reorders a split within its group before moving across a row boundary", async () => {
  window.history.replaceState(null, "", "/?layout=group-rows");
  const first = { id: "a", name: "Playlists" };
  const second = { id: "b", name: "Playback" };
  fixture.shells = [
    {
      environmentId: "e",
      id: "origin",
      projectId: "music",
      group: first,
      archivedAt: null,
      updatedAt: "1",
    },
  ];
  fixture.panes = [
    { ...pane("origin", 0, 0), laneGroup: first },
    { ...pane("right", 0, 1), laneGroup: first },
    { ...pane("lower", 1, 0), laneGroup: second },
  ];
  const { scene, cursor } = createWorkspaceScene({
    id: "onirigiri-t3",
    gridAxes: "spatial",
    panes: fixture.panes,
  });
  writePaneLayout(
    "group-rows",
    placePaneInSplit(serializeWorkspaceLayout(scene, cursor), "thread:e:right", {
      anchorPaneId: "thread:e:origin",
      position: "below",
    }),
  );
  await render();
  await key("ArrowDown", true);
  expect(status()).toContain("split 2: origin");
  expect(fixture.setGroup).not.toHaveBeenCalled();
  await key("ArrowDown", true);
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "origin", expectedGroup: first, group: second },
  });
});

it("lets a tool reorder within a split without leaving its sidebar group", async () => {
  window.history.replaceState(null, "", "/?layout=group-rows");
  const first = { id: "a", name: "Playlists" };
  const second = { id: "b", name: "Playback" };
  fixture.shells = [
    {
      environmentId: "e",
      id: "origin",
      projectId: "music",
      group: first,
      archivedAt: null,
      updatedAt: "1",
    },
  ];
  fixture.panes = [
    { ...pane("origin", 0, 0), laneGroup: first },
    {
      ...pane("right", 0, 1),
      laneGroup: first,
      surfaceKind: "terminal",
      data: {
        paneId: "thread:e:right",
        kind: "terminal",
        environmentId: "e",
        threadId: "origin",
        terminalId: "test",
      },
    },
    { ...pane("lower", 1, 0), laneGroup: second },
  ];
  const { scene, cursor } = createWorkspaceScene({
    id: "onirigiri-t3",
    gridAxes: "spatial",
    panes: fixture.panes,
  });
  writePaneLayout(
    "group-rows",
    placePaneInSplit(serializeWorkspaceLayout(scene, cursor), "thread:e:right", {
      anchorPaneId: "thread:e:origin",
      position: "below",
    }),
  );
  await render();
  expect(status()).toContain("split 2: right");
  await key("ArrowUp", true);
  expect(status()).toContain("split 1: right");
  await key("ArrowUp", true);
  expect(fixture.setGroup).not.toHaveBeenCalled();
});

it.each([false, true])(
  "moves the host and parked tabs and reports failed chats (rejection %s)",
  async (reject) => {
    const notify = vi.spyOn(toastManager, "add");
    if (reject) fixture.setGroup.mockResolvedValueOnce({ _tag: "Failure" });
    window.history.replaceState(null, "", "/?layout=group-rows");
    const first = { id: "a", name: "Playlists" };
    const second = { id: "b", name: "Playback" };
    localStorage.setItem(
      "onirigiri-t3:chat-tabs",
      JSON.stringify([
        {
          hostId: "thread:e:parked",
          activeId: "thread:e:origin",
          tabs: [{ id: "thread:e:parked" }, { id: "thread:e:origin" }],
        },
      ]),
    );
    fixture.shells = ["parked", "origin"].map((id) => ({
      environmentId: "e",
      id,
      title: id + " chat",
      projectId: id,
      group: first,
      archivedAt: null,
      updatedAt: "1",
    }));
    fixture.panes = [
      { ...pane("origin", 0, 0), laneGroup: first },
      { ...pane("right", 1, 0), laneGroup: second },
    ];
    await render();
    await key("ArrowDown", true);
    if (reject) {
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Could not move parked chat" }),
      );
    } else {
      expect(notify).not.toHaveBeenCalled();
    }
    expect(fixture.setGroup).toHaveBeenCalledTimes(2);
    for (const threadId of ["origin", "parked"])
      expect(fixture.setGroup).toHaveBeenCalledWith({
        environmentId: "e",
        input: { threadId, group: second, expectedGroup: first },
      });
  },
);

it("leaves the last group when there is no Ungrouped row yet", async () => {
  window.history.replaceState(null, "", "/?layout=group-rows");
  const group = { id: "g1", name: "Playlists" };
  fixture.shells = [
    { environmentId: "e", id: "origin", projectId: "p1", group, archivedAt: null, updatedAt: "1" },
  ];
  fixture.panes = [{ ...pane("origin", 0, 0), laneGroup: group }];
  await render();
  await key("ArrowUp", true);
  expect(fixture.setGroup).not.toHaveBeenCalled();
  await key("ArrowDown", true);
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "origin", group: null, expectedGroup: group },
  });
});

it("keeps a manual row through a quick Strip round trip without moving chats in the sidebar", async () => {
  window.history.replaceState(null, "", "/?layout=freeform");
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  await key("ArrowDown", true);
  const click = async (label: string) => {
    await act(() => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
  };
  await click("Workspace settings");
  const clickText = async (label: string) => {
    const target = [...host.querySelectorAll<HTMLButtonElement>(".spatial-settings button")].find(
      (b) => b.textContent?.trim() === label,
    )!;
    await act(() => target.click());
  };
  await clickText("Strip");
  const position = { paneId: "thread:e:origin", plane: 1, slot: 0 };
  expect(threadLayoutPositions(readPaneLayout("freeform")!)).toContainEqual(position);
  await key("ArrowRight", true);
  await clickText("2D");
  expect(threadLayoutPositions(readPaneLayout("strip")!)).toContainEqual({
    paneId: "thread:e:origin",
    plane: 0,
    slot: 1,
  });
  expect(status()).toContain("Grid cell (0, 1), split 1: origin");
  expect(fixture.setGroup).not.toHaveBeenCalled();
});

it.each(["freeform", "strip", "group-strip", "group-rows"] as const)(
  "applies the destination sidebar group only when docking in a linked grid (%s)",
  async (mode) => {
    const group = { id: "g1", name: "Playlists" };
    fixture.shells = [
      { environmentId: "e", id: "origin", projectId: "p1", archivedAt: null, updatedAt: "1" },
    ];
    const target = { ...pane("right", 0, 1), laneGroup: group };
    function Dock() {
      const { onDock } = usePaneGroups(mode, [target], [], []);
      return <button onClick={() => onDock("thread:e:origin", target.paneId)}>Dock</button>;
    }
    await act(() => root.render(<Dock />));
    await act(() => host.querySelector("button")!.click());
    if (mode === "group-rows") {
      expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
        environmentId: "e",
        input: { threadId: "origin", group, expectedGroup: null },
      });
    } else {
      expect(fixture.setGroup).not.toHaveBeenCalled();
    }
  },
);

async function renderGroupedTabs(mode: "group-rows" | "group-columns") {
  window.history.replaceState(null, "", "/?layout=" + mode);
  const group = { id: "a", name: "Playlists" };
  const other = { id: "b", name: "Playback" };
  const rows = mode === "group-rows";
  const origin = { ...pane("origin", 0, 0), laneGroup: group };
  const target = { ...pane("target", rows ? 1 : 0, rows ? 0 : 1), laneGroup: other };
  const parked = { ...pane("parked", rows ? 0 : 1, rows ? 1 : 0), laneGroup: group };
  localStorage.setItem(
    "onirigiri-t3:chat-tabs",
    JSON.stringify([
      {
        hostId: origin.paneId,
        activeId: origin.paneId,
        tabs: [{ id: origin.paneId }, { id: parked.paneId }],
      },
    ]),
  );
  fixture.shells = ["origin", "parked", "target"].map((id) => ({
    environmentId: "e",
    id,
    projectId: "music",
    group: id === "target" ? other : group,
    archivedAt: null,
    updatedAt: "1",
  }));
  fixture.panes = [origin, target];
  await act(async () => render());
  const tab = host.querySelector<HTMLElement>('[data-spatial-tab-id="thread:e:parked"]')!;
  fixture.panes = [origin, parked, target];
  return { tab, group, other };
}

async function dropOnTarget(tab: HTMLElement) {
  const anchor = host.querySelector('[data-onirigiri-pane-id="thread:e:target"]')!;
  Object.defineProperty(document, "elementsFromPoint", {
    configurable: true,
    value: () => [anchor],
  });
  try {
    await act(() => {
      tab.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 600, clientY: 700 }));
      window.dispatchEvent(new PointerEvent("pointerup"));
      vi.advanceTimersByTime(0);
    });
  } finally {
    Reflect.deleteProperty(document, "elementsFromPoint");
  }
}

it("keeps the requested split when sidebar membership arrives after detaching", async () => {
  const { tab, other } = await renderGroupedTabs("group-rows");
  await dropOnTarget(tab);
  await key("ArrowLeft");
  expect(status()).toContain("origin");
  fixture.panes = fixture.panes.map((p) =>
    p.paneId === "thread:e:parked" ? { ...p, laneGroup: other, planeIndex: 1, slotIndex: 1 } : p,
  );
  await render();
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(status()).toContain("origin");
  const row = readPaneLayout("group-rows")!.columns.filter((c) => c.planeIndex === 1);
  expect(row.map((c) => c.cells.map((cell) => cell.paneId))).toEqual([
    ["thread:e:target", "thread:e:parked"],
  ]);
});

it.each(["timeout", "anchor move"])("discards an obsolete group split after %s", async (reason) => {
  const { tab, other } = await renderGroupedTabs("group-rows");
  await dropOnTarget(tab);
  if (reason === "timeout") vi.setSystemTime(Date.now() + 60_000);
  else {
    fixture.panes = fixture.panes.map((p) =>
      p.paneId === "thread:e:target" ? { ...p, laneGroup: { id: "c", name: "Third" } } : p,
    );
    await render();
  }
  fixture.panes = fixture.panes.map((p) =>
    p.paneId === "thread:e:origin"
      ? p
      : {
          ...p,
          laneGroup: other,
          planeIndex: 1,
          slotIndex: p.paneId === "thread:e:target" ? 0 : 1,
        },
  );
  await render();
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(readPaneLayout("group-rows")!.columns.filter((c) => c.planeIndex === 1)).toHaveLength(2);
});

it("keeps a detached chat in its original row when the sidebar rejects a drop", async () => {
  const { tab, group, other } = await renderGroupedTabs("group-rows");
  fixture.setGroup.mockResolvedValue({ _tag: "Failure" });
  await dropOnTarget(tab);
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "parked", group: other, expectedGroup: group },
  });
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(threadLayoutPositions(readPaneLayout("group-rows")!)).toContainEqual({
    paneId: "thread:e:parked",
    plane: 0,
    slot: 1,
  });
  fixture.panes = fixture.panes.map((p) =>
    p.paneId === "thread:e:parked" ? { ...p, laneGroup: other, planeIndex: 1, slotIndex: 1 } : p,
  );
  await render();
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(readPaneLayout("group-rows")!.columns.filter((c) => c.planeIndex === 1)).toHaveLength(2);
});

it("detaches a tab into its sidebar column without shifting neighboring groups", async () => {
  const { tab } = await renderGroupedTabs("group-columns");
  fixture.readLocalApi.mockReturnValueOnce({ contextMenu: { show: async () => "new-column" } });
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  });
  expect(fixture.setGroup).not.toHaveBeenCalled();
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(threadLayoutPositions(readPaneLayout("group-columns")!)).toEqual([
    { paneId: "thread:e:origin", plane: 0, slot: 0 },
    { paneId: "thread:e:target", plane: 0, slot: 1 },
    { paneId: "thread:e:parked", plane: 1, slot: 0 },
  ]);
});

it("protects the adjacent sidebar column when splitting a chat", async () => {
  const { tab, other } = await renderGroupedTabs("group-columns");
  const neighbor = { ...pane("neighbor", 1, 1), laneGroup: other };
  fixture.panes.push(neighbor);
  fixture.readLocalApi.mockReturnValueOnce({ contextMenu: { show: async () => "split-down" } });
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  });
  await act(() => window.dispatchEvent(new Event("pagehide")));
  const layout = readPaneLayout("group-columns")!;
  expect(layout.columns[0]!.cells.map((cell) => cell.paneId)).toEqual([
    "thread:e:origin",
    "thread:e:parked",
  ]);
  expect(threadLayoutPositions(layout)).toContainEqual({
    paneId: neighbor.paneId,
    plane: 1,
    slot: 1,
  });
  await key("ArrowRight", true);
  expect(fixture.setGroup).toHaveBeenCalledWith({
    environmentId: "e",
    input: { threadId: "parked", group: other, expectedGroup: { id: "a", name: "Playlists" } },
  });
});

it("does not pull a chat into a different sidebar column", async () => {
  window.history.replaceState(null, "", "/?layout=group-columns");
  fixture.panes = [
    { ...pane("origin", 0, 0), laneGroup: { id: "a", name: "First" } },
    { ...pane("target", 0, 1), laneGroup: { id: "b", name: "Second" } },
  ];
  await render();
  await command("BracketRight");
  await key("ArrowRight");
  expect(status()).toContain("Grid cell (1, 0), split 1: target");
  expect(fixture.setGroup).not.toHaveBeenCalled();
});

it("moves a parked chat from a different group when splitting onto its host", async () => {
  const { tab, group, other } = await renderGroupedTabs("group-rows");
  fixture.shells = fixture.shells.map((t) => (t.id === "parked" ? { ...t, group: other } : t));
  fixture.readLocalApi.mockReturnValueOnce({ contextMenu: { show: async () => "split-down" } });
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  });
  expect(fixture.setGroup).toHaveBeenCalledExactlyOnceWith({
    environmentId: "e",
    input: { threadId: "parked", group, expectedGroup: other },
  });
  await act(() => window.dispatchEvent(new Event("pagehide")));
  expect(readPaneLayout("group-rows")!.columns[0]!.cells.map((cell) => cell.paneId)).toEqual([
    "thread:e:origin",
    "thread:e:parked",
  ]);
});

it("applies Strip immediately and keeps the workspace usable under settings", async () => {
  fixture.panes = [pane("origin", 0, 0), pane("right", 0, 1)];
  await render();
  await openRows();
  const grid = fixture.lifecycle;
  await act(() => host.querySelector<HTMLButtonElement>('[data-layout-choice="strip"]')!.click());
  expect(fixture.lifecycle).not.toBe(grid);
  await key("ArrowDown");
  expect(status()).toContain("Grid cell (0, 0), split 1: origin");
  await key("ArrowRight");
  expect(status()).toContain("Grid cell (1, 0), split 1: right");
  expect(host.querySelector(".spatial-settings")).not.toBeNull();
});

it("shows one label per visible group in Strip and keeps distinct IDs with identical names", async () => {
  window.history.replaceState(null, "", "/?layout=group-strip");
  fixture.panes = ["origin", "right", "last"].map((id, slot) => ({
    ...pane(id, 0, slot),
    laneGroup: { id: slot === 2 ? "b" : "a", name: "Design" },
  }));
  await render();
  const world = host.querySelector<HTMLElement>("[data-onirigiri-world-surface]")!;
  Object.defineProperty(world, "offsetWidth", { value: 1200 });
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
    this: HTMLElement,
  ) {
    const item = fixture.panes.find((p) => p.paneId === this.dataset.onirigiriPaneId);
    return item
      ? new DOMRect((item.slotIndex ?? 0) * 210, 5, 200, 300)
      : new DOMRect(0, 0, 1200, 900);
  });
  await act(() => vi.advanceTimersByTime(1500));
  expect(host.querySelector(".spatial-group-labels")).toBeNull();
  await key("o");
  await act(() => vi.advanceTimersByTime(1500));
  await act(() => {
    for (const el of world.querySelectorAll<HTMLElement>(':scope > [data-onirigiri-slot="pane"]')) {
      const item = fixture.panes.find((p) => p.paneId === el.dataset.onirigiriPaneId);
      if (!item) continue;
      el.style.transform = `translate3d(${(item.slotIndex ?? 0) * 210}px, 5px, 0px) scale(1)`;
      el.style.width = "200px";
      el.style.height = "300px";
    }
    world.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
  });
  const labels = [...host.querySelectorAll<HTMLElement>(".spatial-group-label")];
  expect(labels.map((label) => label.textContent)).toEqual(["Design", "Design"]);
  expect(labels.map((label) => label.style.left)).toEqual(["205px", "520px"]);
});

it("navigates from the focused pane when pressing Option+Arrow while typing in an unfocused pane", async () => {
  vi.stubEnv("MODE", "all-live");
  setViewport(3200, 900);
  fixture.panes = [pane("origin", 0, 0), pane("middle", 0, 1), pane("far-right", 0, 2)];
  await render("origin");
  expect(status()).toContain("Grid cell (0, 0), split 1: origin");

  const farRightPane = host.querySelector<HTMLElement>(
    '[data-onirigiri-pane-id="thread:e:far-right"]',
  )!;
  const editor = document.createElement("div");
  editor.dataset.testid = "composer-editor";
  editor.setAttribute("contenteditable", "true");
  Object.defineProperty(editor, "isContentEditable", { value: true });
  editor.tabIndex = 0;
  editor.textContent = "typing here";
  farRightPane.append(editor);
  editor.focus();
  const selection = window.getSelection()!;
  const range = document.createRange();
  range.setStart(editor.firstChild!, editor.textContent.length);
  range.setEnd(editor.firstChild!, editor.textContent.length);
  selection.removeAllRanges();
  selection.addRange(range);
  expect(document.activeElement).toBe(editor);

  let handledByComposer = false;
  window.addEventListener(
    "onirigiri-composer-navigation",
    () => {
      handledByComposer = true;
    },
    { once: true },
  );
  await act(() => {
    editor.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        code: "ArrowRight",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await act(() => vi.advanceTimersByTime(120));
  expect(handledByComposer).toBe(true);
  expect(status()).toContain("Grid cell (1, 0), split 1: middle");
  expect(document.activeElement).not.toBe(editor);
});
