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
import { parkedChatIds, type ChatTabGroups } from "./chatTabs";
import { SpatialWorkspace } from "./SpatialWorkspace";
import type { ToolPaneController } from "./SpatialSurfaceHost";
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
  chats: [] as string[],
  focused: "thread:e:owner",
}));

vi.mock("@t3tools/web/src/state/entities", async (importOriginal) => {
  const shells = ["owner", "a", "b", "c"].map((id) => ({ environmentId: "e", id, title: id }));
  return {
    ...(await importOriginal<typeof import("@t3tools/web/src/state/entities")>()),
    useVisibleThreadShells: () => shells,
  };
});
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
    useWorkspacePanes: (
      _mode: string,
      tools: ToolPane[],
      dismissed: ReadonlySet<string>,
      _drafts: unknown,
      tabs: ChatTabGroups,
    ) =>
      useMemo(() => {
        const hidden = new Set([...dismissed, ...parkedChatIds(tabs)]);
        fixture.panes = [
          {
            paneId: "thread:e:owner",
            surfaceKind: "thread",
            title: "Owner",
            planeIndex: 0,
            slotIndex: 0,
            data: { environmentId: "e", threadId: "owner" },
          },
          ...fixture.chats
            .filter((threadId) => !hidden.has(`thread:e:${threadId}`))
            .map((threadId) => ({
              paneId: `thread:e:${threadId}`,
              surfaceKind: "thread",
              title: threadId,
              planeIndex: 0,
              slotIndex: 1,
              data: { environmentId: "e", threadId },
            })),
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
      }, [tools, dismissed, tabs]),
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
            getLayout: () => fixture.layouts.at(-1) ?? props.initialLayout,
            getScene: () => ({ padding: 0 }),
            getSnapshot: () => ({ focusedPaneId: fixture.focused, presentationMode: "normal" }),
            focusPane: (paneId: string) => {
              fixture.focused = paneId;
              return true;
            },
            restoreLayout: (layout: unknown) => {
              fixture.layouts.push(layout);
              props.onLayoutChange?.(
                layout as Parameters<NonNullable<OnirigiriWorkspaceProps["onLayoutChange"]>>[0],
                { layoutRevision: fixture.layouts.length } as Parameters<
                  NonNullable<OnirigiriWorkspaceProps["onLayoutChange"]>
                >[1],
              );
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
    isPaneClosing,
  }: {
    children: ReactNode;
    controller: ToolPaneController;
    isPaneClosing: (id: string) => boolean;
  }) => {
    fixture.controller = controller;
    fixture.isPaneClosing = isPaneClosing;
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
const tabs = [
  { id: "diff", kind: "diff" },
  { id: "files", kind: "files" },
  { id: "lineage", kind: "lineage" },
];
let host: HTMLDivElement;
let root: Root;

function stored(): ToolPane[] {
  return JSON.parse(localStorage.getItem(storageKey) ?? "[]");
}
async function openMenu(surfaceId: string, choice: string | null) {
  fixture.menu.mockResolvedValueOnce(choice);
  await act(async () => {
    host
      .querySelector(`[data-tab="${surfaceId}"]`)!
      .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 40, clientY: 12 }));
  });
}
function columns() {
  const layout = fixture.layouts.at(-1) as {
    columns: { cells: { paneId: string | null }[] }[];
  };
  return layout.columns.map((column) => column.cells.map((cell) => cell.paneId));
}

beforeEach(() => {
  stubWorkspaceFrames();
  fixture.menu.mockReset();
  fixture.layouts.length = 0;
  fixture.selected = [];
  fixture.chats = [];
  fixture.focused = "thread:e:owner";
  localStorage.clear();
  localStorage.setItem(
    storageKey,
    JSON.stringify([{ ...owner, paneId: "tool-group", kind: "surface", surface: tabs[0], tabs }]),
  );
  window.history.replaceState(null, "", "/?layout=freeform");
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

it("offers split, new column and close actions for a tab among siblings, without a link for tool tabs", async () => {
  await mount();
  await openMenu("files", null);
  const [items, position] = fixture.menu.mock.calls[0]!;
  expect(items.map((item: { id: string }) => item.id)).toEqual([
    "split-down",
    "split-left",
    "split-right",
    "new-column",
    "close",
    "close-others",
  ]);
  expect(position).toEqual({ x: 40, y: 12 });
  expect(stored()[0]!.tabs).toHaveLength(3);
});

it("closes the other tabs and keeps the chosen one active", async () => {
  await mount();
  await openMenu("files", "close-others");
  expect(stored()).toEqual([{ ...owner, paneId: "tool-group", kind: "surface", surface: tabs[1] }]);
});

it("closes only the chosen tab", async () => {
  await mount();
  await openMenu("lineage", "close");
  expect(stored()[0]!.tabs!.map((tab) => tab.id)).toEqual(["diff", "files"]);
});

it("splits a tab down into its own pane below the pane it left", async () => {
  await mount();
  await openMenu("files", "split-down");
  const panes = stored();
  expect(panes).toHaveLength(2);
  expect(panes[0]!.tabs!.map((tab) => tab.id)).toEqual(["diff", "lineage"]);
  expect(panes[1]!.surface).toEqual(tabs[1]);
  expect(columns()).toEqual([["thread:e:owner"], ["tool-group", panes[1]!.paneId]]);
});

it("moves a tab to a new column right after its pane", async () => {
  await mount();
  await openMenu("diff", "new-column");
  const panes = stored();
  expect(panes[1]!.surface).toEqual(tabs[0]);
  expect(columns()).toEqual([["thread:e:owner"], ["tool-group"], [panes[1]!.paneId]]);
});

it("splits a tab into the left side of the same cell", async () => {
  await mount();
  await openMenu("diff", "split-left");
  const panes = stored();
  expect(panes[1]!.surface).toEqual(tabs[0]);
  expect(columns()).toEqual([["thread:e:owner"], [panes[1]!.paneId, "tool-group"]]);
});

it("splits a tab into the right side of the same cell", async () => {
  await mount();
  await openMenu("diff", "split-right");
  const panes = stored();
  expect(panes[1]!.surface).toEqual(tabs[0]);
  expect(columns()).toEqual([["thread:e:owner"], ["tool-group", panes[1]!.paneId]]);
});

it("closes every selected tab when the menu opens on one of them", async () => {
  fixture.selected = ["diff", "lineage"];
  await mount();
  await openMenu("lineage", null);
  expect(fixture.menu.mock.calls[0]![0].map((item: { id: string }) => item.id)).toContain(
    "close-selected",
  );
  await openMenu("lineage", "close-selected");
  expect(stored()).toEqual([{ ...owner, paneId: "tool-group", kind: "surface", surface: tabs[1] }]);
  await openMenu("files", null);
  expect(fixture.menu.mock.calls[2]![0].map((item: { id: string }) => item.id)).toEqual(["close"]);
});

it("closes selected chat tabs, including the shown one, and shows the tab left in their place", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  fixture.chats = ["a", "b", "c"];
  localStorage.setItem(
    "onirigiri-t3:chat-tabs",
    JSON.stringify([
      {
        tabs: [{ id: "thread:e:a" }, { id: "thread:e:b" }, { id: "thread:e:c" }],
        activeId: "thread:e:a",
      },
    ]),
  );
  await mount();
  fixture.focused = "thread:e:a";
  const tab = (id: string) =>
    host.querySelector<HTMLElement>(`[data-spatial-tab-id="thread:e:${id}"]`)!;
  await act(() => {
    tab("b").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  });
  fixture.menu.mockResolvedValueOnce("close-selected");
  await act(async () => {
    tab("b").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  });
  const [items] = fixture.menu.mock.calls[0]!;
  expect(items.map((item: { id: string }) => item.id)).toContain("close-selected");
  await act(() => vi.runAllTimersAsync());
  expect(fixture.panes.map((pane) => pane.paneId)).toEqual([
    "thread:e:owner",
    "thread:e:c",
    "tool-group",
  ]);
  expect(columns()).toEqual([["thread:e:owner"], ["thread:e:c"], ["tool-group"]]);
  const { cursor } = fixture.layouts.at(-1) as { cursor: { column: number } };
  expect(columns()[cursor.column]).toEqual(["thread:e:c"]);
  expect(localStorage.getItem("onirigiri-t3:chat-tabs")).toBeNull();
});

it("closes every chat tab in a group without leaving a pending swap behind", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  fixture.chats = ["a", "b", "c"];
  localStorage.setItem(
    "onirigiri-t3:chat-tabs",
    JSON.stringify([
      {
        tabs: [{ id: "thread:e:a" }, { id: "thread:e:b" }, { id: "thread:e:c" }],
        activeId: "thread:e:a",
      },
    ]),
  );
  await mount();
  fixture.focused = "thread:e:a";
  const tab = (id: string) =>
    host.querySelector<HTMLElement>(`[data-spatial-tab-id="thread:e:${id}"]`)!;
  await act(() => {
    tab("b").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  });
  await act(() => {
    tab("c").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
  });
  fixture.menu.mockResolvedValueOnce("close-selected");
  await act(async () => {
    tab("c").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  });
  await act(() => vi.runAllTimersAsync());
  expect(fixture.panes.map((pane) => pane.paneId)).toEqual(["thread:e:owner", "tool-group"]);
  expect(columns()).toEqual([["thread:e:owner"], ["tool-group"]]);
  expect(
    host.querySelector(
      '[data-onirigiri-pane-id^="thread:e:"]:not([data-onirigiri-pane-id="thread:e:owner"])',
    ),
  ).toBeNull();
});
