// @vitest-environment jsdom
import type {
  OnirigiriPaneDefinition,
  OnirigiriWorkspaceHandle,
  OnirigiriWorkspaceProps,
  WorkspacePane,
} from "@riteofstring/onirigiri";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { terminalSurface } from "@t3tools/web/src/rightPanelStore";
import { SpatialWorkspace } from "./SpatialWorkspace";
import type { SurfaceToggles, ToolPaneController } from "./SpatialSurfaceHost";
import { toolPaneSurfaces, type ToolPane } from "./useToolPanes";
import { stubWorkspaceFrames } from "./workspaceTestMocks";

const fixture = vi.hoisted(() => ({
  panes: [] as OnirigiriPaneDefinition[],
  controller: null as ToolPaneController | null,
  isPaneClosing: (_id: string): boolean => false,
  closeTerminal: vi.fn(),
  confirm: vi.fn(),
  menu: vi.fn(),
  layouts: [] as unknown[],
  selected: [] as string[],
  toggles: null as SurfaceToggles | null,
}));

vi.mock("@tanstack/react-router", () => {
  const router = { navigate: vi.fn(), matchRoutes: () => [], subscribe: () => () => {} };
  return { useRouter: () => router };
});
vi.mock("@t3tools/web/src/state/terminal", () => ({ terminalEnvironment: { close: {} } }));
vi.mock("@t3tools/web/src/state/use-atom-command", () => ({
  useAtomCommand: (_command: unknown, label: string) =>
    label === "terminal close" ? fixture.closeTerminal : vi.fn(),
}));
vi.mock("@t3tools/web/src/lib/terminalCloseConfirm", () => ({
  confirmTerminalClose: fixture.confirm,
}));
vi.mock("./SpatialSurfaceProvider", async () => (await import("./workspaceTestMocks")).controller);
vi.mock("./useWorkspacePanes", async () => {
  const { useMemo } = await import("react");
  return {
    threadPaneId: (environmentId: string, threadId: string) =>
      `thread:${environmentId}:${threadId}`,
    useWorkspacePanes: (_mode: string, tools: ToolPane[]) =>
      useMemo(() => {
        fixture.panes = [
          {
            paneId: "thread:e:owner",
            surfaceKind: "thread",
            title: "Owner",
            planeIndex: 0,
            slotIndex: 0,
            data: { environmentId: "e", threadId: "owner" },
          },
          ...tools.map((tool, index) => ({
            paneId: tool.paneId,
            surfaceKind: "surface",
            title: "Terminal",
            planeIndex: 0,
            slotIndex: index + 1,
            data: tool,
          })),
        ];
        return fixture.panes;
      }, [tools]),
  };
});
vi.mock("@riteofstring/onirigiri", async (importOriginal) => {
  const engine = await importOriginal<typeof import("@riteofstring/onirigiri")>();
  const { useImperativeHandle } = await import("react");
  return {
    ...engine,
    OnirigiriWorkspace: (
      props: OnirigiriWorkspaceProps & { ref: React.Ref<OnirigiriWorkspaceHandle> },
    ) => {
      useImperativeHandle(
        props.ref,
        () =>
          ({
            getLayout: () => props.initialLayout,
            getScene: () => ({ padding: 0 }),
            getSnapshot: () => ({ focusedPaneId: "thread:e:owner", presentationMode: "normal" }),
            focusPane: () => true,
            restoreLayout: (layout: unknown) => {
              fixture.layouts.push(layout);
              return true;
            },
            configurePane: () => true,
            renamePane: () => true,
            closePane: (paneId: string) => {
              const pane = fixture.panes.find((entry) => entry.paneId === paneId)!;
              return Promise.resolve(props.onPaneClose?.(pane as WorkspacePane));
            },
          }) as unknown as OnirigiriWorkspaceHandle,
      );
      return (
        <>
          {fixture.panes.map((pane) => (
            <div key={pane.paneId}>
              {props.renderPane?.(
                pane as WorkspacePane,
                { focused: true, visible: true, maximized: false } as Parameters<
                  NonNullable<OnirigiriWorkspaceProps["renderPane"]>
                >[1],
              )}
              {pane.surfaceKind !== "thread" ? (
                <button onClick={() => void props.onPaneClose?.(pane as WorkspacePane)}>
                  Close terminal group
                </button>
              ) : null}
            </div>
          ))}
        </>
      );
    },
  };
});
vi.mock("./useSavedPanePictures", async () => (await import("./workspaceTestMocks")).savedPictures);
vi.mock("./WorkspaceToolbar", () => ({ WorkspaceToolbar: () => null }));
vi.mock("./WorkspaceTooltips", async () => (await import("./workspaceTestMocks")).tooltips);
vi.mock("./ToolPaneView", () => ({
  ToolPaneView: ({
    pane,
    tabs,
  }: {
    pane: ToolPane;
    tabs?: {
      menu?: (
        surfaceId: string,
        event: React.MouseEvent<HTMLElement>,
        selectedIds: readonly string[],
      ) => void;
    };
  }) => (
    <section aria-label="Tool pane" data-pane={pane.paneId}>
      {toolPaneSurfaces(pane).map((surface) => (
        <span
          key={surface.id}
          data-tab={surface.id}
          onContextMenu={(event) => tabs?.menu?.(surface.id, event, fixture.selected)}
        >
          {surface.id}
        </span>
      ))}
    </section>
  ),
}));
vi.mock("./SpatialSurfaceHost", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./SpatialSurfaceHost")>()),
  SpatialSurfaceHost: ({
    children,
    controller,
    toggles,
  }: {
    children: ReactNode;
    controller: ToolPaneController;
    toggles?: SurfaceToggles;
  }) => {
    fixture.controller = controller;
    fixture.toggles = toggles ?? null;
    return children;
  },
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
vi.mock("@t3tools/web/src/localApi", () => ({
  readLocalApi: () => ({ contextMenu: { show: fixture.menu } }),
}));
vi.mock("./SavedPanePicture", () => ({ SavedPanePicture: () => null }));
vi.mock("./ThreadCard", () => ({
  PaneLoading: () => null,
  ThreadCard: () => null,
}));
vi.mock("./DraftPane", () => ({ DraftPane: () => null }));
vi.mock("@t3tools/web/src/hooks/useHandleNewThread", () => {
  const newThread = vi.fn();
  return { useNewThreadHandler: () => newThread };
});
vi.mock("./ThreadPane", async () => {
  const { createContext } = await import("react");
  return {
    SpatialWorkspaceActiveContext: createContext(true),
    ThreadPane: () => <textarea aria-label="Thread composer" />,
  };
});

const owner = { environmentId: "e" as EnvironmentId, threadId: "owner" as ThreadId };
const storageKey = "onirigiri-t3:tool-panes";
const hiddenKey = "onirigiri-t3:hidden-tool-panes";
let host: HTMLDivElement;
let root: Root;

const ids = (key: string) =>
  (JSON.parse(localStorage.getItem(key) ?? "[]") as ToolPane[]).map((pane) => pane.paneId);
function columns() {
  const layout = fixture.layouts.at(-1) as {
    columns: { cells: { paneId: string | null }[] }[];
  };
  return layout.columns.map((column) => column.cells.map((cell) => cell.paneId));
}

beforeEach(() => {
  stubWorkspaceFrames();
  fixture.layouts.length = 0;
  fixture.toggles = null;
  localStorage.clear();
  localStorage.setItem(
    storageKey,
    JSON.stringify([
      {
        ...owner,
        paneId: "tool-term",
        kind: "surface",
        surface: { ...terminalSurface("onirigiri-pane-a") },
      },
      { ...owner, paneId: "tool-files", kind: "surface", surface: { id: "files", kind: "files" } },
      {
        ...owner,
        threadId: "other",
        paneId: "tool-other",
        kind: "surface",
        surface: { id: "diff", kind: "diff" },
      },
    ]),
  );
  window.history.replaceState(null, "", "/?layout=rows");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  await act(() =>
    root.render(<SpatialWorkspace active target={{ kind: "server", threadRef: owner }} />),
  );
}

it("hides a chat's terminals without closing them and brings them back below the chat", async () => {
  await mount();
  let handled: boolean | undefined;
  await act(() => {
    handled = fixture.toggles!.toggleTerminal!(owner);
  });
  expect(handled).toBe(true);
  expect(ids(storageKey)).toEqual(["tool-files", "tool-other"]);
  expect(ids(hiddenKey)).toEqual(["tool-term"]);
  expect(fixture.closeTerminal).not.toHaveBeenCalled();
  await act(() => {
    handled = fixture.toggles!.toggleTerminal!(owner);
  });
  expect(handled).toBe(true);
  expect(ids(storageKey)).toEqual(["tool-files", "tool-other", "tool-term"]);
  expect(localStorage.getItem(hiddenKey)).toBeNull();
  expect(columns()).toContainEqual(["thread:e:owner", "tool-term"]);
});

it("hides and restores a chat's side panes to its right, leaving other chats' panes alone", async () => {
  await mount();
  await act(() => fixture.toggles!.toggleSidePane!(owner));
  expect(ids(storageKey)).toEqual(["tool-term", "tool-other"]);
  expect(ids(hiddenKey)).toEqual(["tool-files"]);
  await act(() => fixture.toggles!.toggleSidePane!(owner));
  expect(ids(hiddenKey)).toEqual([]);
  const order = columns().flat();
  expect(order.indexOf("tool-files")).toBe(order.indexOf("thread:e:owner") + 1);
});

it("opens a chooser beside a chat with no side panes, and leaves a missing terminal to the chat", async () => {
  localStorage.setItem(storageKey, "[]");
  await mount();
  let handled: boolean | undefined;
  await act(() => {
    handled = fixture.toggles!.toggleTerminal!(owner);
  });
  expect(handled).toBe(false);
  expect(ids(storageKey)).toEqual([]);
  await act(() => fixture.toggles!.toggleSidePane!(owner));
  const panes = JSON.parse(localStorage.getItem(storageKey)!) as ToolPane[];
  expect(panes).toHaveLength(1);
  expect(panes[0]).toMatchObject({ ...owner, kind: "empty" });
  expect(columns()).toEqual([["thread:e:owner"], [panes[0]!.paneId]]);
});
