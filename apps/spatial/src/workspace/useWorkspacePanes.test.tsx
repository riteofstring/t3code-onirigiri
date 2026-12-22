import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useWorkspaceFocusedThreadStore } from "@t3tools/web/src/workspaceFocusedThreadStore";
import {
  createWorkspaceScene,
  serializeWorkspaceLayout,
  assertOnirigiriLayout,
} from "@riteofstring/onirigiri";
import {
  reconcilePaneLayout,
  replacePane,
  placePaneInSplit,
  restoreChatTabSlots,
} from "./workspaceLayout";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  joinChat,
  moveChatTab,
  readChatTabGroups,
  selectChatTab,
  type ChatTabGroups,
} from "./chatTabs";
import {
  threadPaneId,
  useWorkspacePanes,
  type WorkspaceDraft,
  type WorkspaceLayoutMode,
} from "./useWorkspacePanes";
import { useToolPanes } from "./useToolPanes";

const data = vi.hoisted(() => ({
  catalogReady: true,
  bootstrapped: true,
  localEnvironmentEnabled: true,
  primaryEnvironmentId: "e" as string | null,
  threads: [
    {
      id: "one",
      projectId: "p1",
      environmentId: "e",
      title: "One",
      group: { id: "g", name: "Design" },
      archivedAt: null,
      settledOverride: null as "settled" | "active" | null,
      updatedAt: "3",
    },
    {
      id: "two",
      projectId: "p1",
      environmentId: "e",
      title: "Two",
      archivedAt: null,
      settledOverride: null as "settled" | "active" | null,
      updatedAt: "2",
    },
    {
      id: "three",
      projectId: "p2",
      environmentId: "e",
      title: "Three",
      group: { id: "g", name: "Design" },
      archivedAt: null,
      settledOverride: null as "settled" | "active" | null,
      updatedAt: "1",
    },
  ],
  projects: ["p1", "p2"].map((id) => ({ environmentId: "e", id, title: id })),
}));
vi.mock("@t3tools/web/src/state/entities", () => ({
  useAllEnvironmentShellsBootstrapped: () => data.bootstrapped,
  useProjects: () => data.projects,
  useQuietThreadShells: () => data.threads,
}));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => ({ isReady: data.catalogReady }) }));
vi.mock("@t3tools/web/src/connection/catalog", () => ({
  environmentCatalog: { catalogValueAtom: {} },
}));
vi.mock("@t3tools/web/src/hostedPairing", () => ({ isHostedStaticApp: () => false }));
vi.mock("@t3tools/web/src/state/environments", () => ({
  usePrimaryEnvironmentId: () => data.primaryEnvironmentId,
}));
vi.mock("@t3tools/web/src/uiStateStore", () => ({
  legacyProjectCwdPreferenceKey: () => "unused",
  useUiStateStore: () => [],
}));

let tools: ReturnType<typeof useToolPanes>;
let panes: ReturnType<typeof useWorkspacePanes>;
let renderer: ReactTestRenderer | undefined;
let tabs: ChatTabGroups = [];
let drafts: WorkspaceDraft[] = [];
let openedSettled: ReadonlySet<string> = new Set();
function Probe({ mode, dismissed }: { mode: WorkspaceLayoutMode; dismissed: ReadonlySet<string> }) {
  const currentTools = useToolPanes();
  const currentPanes = useWorkspacePanes(
    mode,
    currentTools.toolPanes,
    dismissed,
    drafts,
    tabs,
    openedSettled,
  );
  useEffect(() => {
    tools = currentTools;
    panes = currentPanes;
  });
  return null;
}
async function render(mode: WorkspaceLayoutMode, dismissed = new Set<string>()) {
  await act(() => {
    const element = <Probe mode={mode} dismissed={dismissed} />;
    if (renderer) renderer.update(element);
    else renderer = create(element);
  });
}
const id = (thread: string) => threadPaneId("e", thread);
const positions = () => panes!.map((pane) => [pane.paneId, pane.planeIndex, pane.slotIndex]);
function currentLayout() {
  const { scene, cursor } = createWorkspaceScene({
    id: "onirigiri-t3",
    gridAxes: "spatial",
    panes: [...panes!],
  });
  return serializeWorkspaceLayout(scene, cursor);
}
beforeEach(() => {
  data.catalogReady = true;
  data.bootstrapped = true;
  data.localEnvironmentEnabled = true;
  data.primaryEnvironmentId = "e";
  openedSettled = new Set();
  data.threads = data.threads.map((thread) => ({ ...thread, settledOverride: null }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null, setItem: () => {} },
    desktopBridge: { getLocalEnvironmentEnabled: () => data.localEnvironmentEnabled },
  });
});

it("waits for the environment catalog before providing an initial pane layout", async () => {
  data.catalogReady = false;
  await render("freeform");
  expect(panes).toBeNull();
  data.catalogReady = true;
  await render("freeform");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("two"), 0, 1],
    [id("three"), 1, 0],
  ]);
});
afterEach(async () => {
  if (renderer) await act(() => renderer!.unmount());
  renderer = undefined;
  tabs = [];
  drafts = [];
  useWorkspaceFocusedThreadStore.getState().setSidebarThreadKeys([]);
  vi.unstubAllGlobals();
});

it.each(["strip", "freeform"] as const)(
  "adds beside the requested chat and dismisses only that chat in %s",
  async (mode) => {
    await render(mode);
    let first = "";
    let second = "";
    const owner = { environmentId: "e" as EnvironmentId, threadId: "two" as ThreadId };
    await act(() => {
      first = tools.addEmpty(owner, null);
    });
    await act(() => {
      tools.openSurface(
        owner,
        {
          id: "terminal:test",
          kind: "terminal",
          resourceId: "test",
          terminalIds: ["test"],
          activeTerminalId: "test",
        },
        first,
      );
    });
    const terminal = tools.toolPanes[0]!;
    await act(() => {
      second = tools.addEmpty(owner, null);
    });
    const original = positions();
    expect(original).toEqual([
      [id("one"), 0, 0],
      [id("two"), 0, 1],
      [second, 0, 2],
      [first, mode === "strip" ? 0 : 1, mode === "strip" ? 3 : 0],
      [id("three"), mode === "strip" ? 0 : 1, mode === "strip" ? 4 : 1],
    ]);
    await render(mode, new Set([id("two")]));
    expect(positions()).toEqual([
      [id("one"), 0, 0],
      [second, 0, 1],
      [first, mode === "strip" ? 0 : 1, mode === "strip" ? 2 : 0],
      [id("three"), mode === "strip" ? 0 : 1, mode === "strip" ? 3 : 1],
    ]);
    expect(panes!.find((pane) => pane.paneId === first)?.data).toBe(terminal);
    expect(tools.toolPanes.find((pane) => pane.paneId === first)).toBe(terminal);
    expect(data.threads.every((thread) => thread.archivedAt === null)).toBe(true);
    await render(mode);
    expect(positions()).toEqual(original);
    expect(tools.toolPanes.find((pane) => pane.paneId === first)).toBe(terminal);
    await render(mode, new Set(data.threads.map((thread) => id(thread.id))));
    expect(positions()).toEqual([
      [second, 0, 0],
      [first, 0, 1],
    ]);
    await render(mode, new Set([id("one"), id("two")]));
    expect(positions()).toEqual([
      [second, 0, 0],
      [first, 0, 1],
      [id("three"), mode === "strip" ? 0 : 1, mode === "strip" ? 2 : 0],
    ]);
  },
);

it("waits for local primary discovery even when the persisted catalog is already ready", async () => {
  data.primaryEnvironmentId = null;
  await render("strip");
  expect(panes).toBeNull();
  data.primaryEnvironmentId = "e";
  await render("strip");
  expect(panes?.map((pane) => pane.paneId)).toEqual([id("one"), id("two"), id("three")]);
});

it.each(["strip", "freeform"] as const)(
  "loads remote %s panes when the local environment is disabled",
  async (mode) => {
    data.primaryEnvironmentId = null;
    data.localEnvironmentEnabled = false;
    data.bootstrapped = false;
    await render(mode);
    expect(panes).toBeNull();

    data.bootstrapped = true;
    await render(mode);
    expect(positions()).toEqual([
      [id("one"), 0, 0],
      [id("two"), 0, 1],
      [id("three"), mode === "strip" ? 0 : 1, mode === "strip" ? 2 : 0],
    ]);
  },
);

it("keeps layout changes responsive without repeated synchronous desktop settings reads", async () => {
  data.primaryEnvironmentId = null;
  data.localEnvironmentEnabled = false;
  const readEnabled = vi.spyOn(window.desktopBridge!, "getLocalEnvironmentEnabled");
  await render("strip");
  expect(panes?.map((pane) => pane.paneId)).toEqual([id("one"), id("two"), id("three")]);

  await render("freeform", new Set([id("two")]));
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("three"), 0, 1],
  ]);
  await render("strip");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("two"), 0, 1],
    [id("three"), 0, 2],
  ]);
  expect(readEnabled).toHaveBeenCalledTimes(1);

  await act(() => renderer!.unmount());
  renderer = undefined;
  data.localEnvironmentEnabled = true;
  await render("strip");
  expect(panes).toBeNull();
  expect(readEnabled).toHaveBeenCalledTimes(2);
});

it("uses groups across projects, keeps tools with their owner and puts ungrouped panes last", async () => {
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("three"), 0, 1],
    [id("two"), 1, 0],
  ]);
  expect(panes?.map((pane) => pane.subtitle)).toEqual(["Design", "Design", "Ungrouped"]);
  expect(panes?.map((pane) => pane.laneGroup?.id ?? null)).toEqual(["g", "g", null]);
  let tool = "";
  await act(() => {
    tool = tools.addEmpty(
      { environmentId: "e" as EnvironmentId, threadId: "one" as ThreadId },
      null,
    );
  });
  await render("group-columns");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [tool, 1, 0],
    [id("three"), 2, 0],
    [id("two"), 0, 1],
  ]);
  await render("group-strip");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [tool, 0, 1],
    [id("three"), 0, 2],
    [id("two"), 0, 3],
  ]);
  expect(panes?.map((pane) => pane.laneGroup?.id ?? null)).toEqual(["g", "g", "g", null]);
  const initial = data.threads;
  try {
    data.threads = initial.map((t) =>
      t.id === "three" ? { ...t, group: { id: "other", name: "Design" } } : t,
    );
    await render("group-columns");
    expect(panes?.map((pane) => pane.laneGroup?.id ?? null)).toEqual(["g", "g", "other", null]);
    expect(positions()).toEqual([
      [id("one"), 0, 0],
      [tool, 1, 0],
      [id("three"), 0, 1],
      [id("two"), 0, 2],
    ]);
  } finally {
    data.threads = initial;
  }
});

it.each(["freeform", "strip"] as const)(
  "seeds %s by activity across projects and keeps chats and drafts independent of sidebar groups",
  async (mode) => {
    const { threads } = data;
    try {
      data.threads = threads.map((t) => (t.id === "three" ? { ...t, updatedAt: "4" } : t));
      useWorkspaceFocusedThreadStore
        .getState()
        .setSidebarThreadKeys([
          scopedThreadKey(scopeThreadRef("e" as EnvironmentId, "two" as ThreadId)),
        ]);
      drafts = [
        { environmentId: "e", projectId: "p1", threadId: "fresh", draftId: "d1" } as WorkspaceDraft,
      ];
      await render(mode);
      const original = positions();
      expect(original).toEqual([
        [id("fresh"), 0, 0],
        [id("three"), 0, 1],
        [id("one"), mode === "strip" ? 0 : 1, mode === "strip" ? 2 : 0],
        [id("two"), mode === "strip" ? 0 : 1, mode === "strip" ? 3 : 1],
      ]);
      expect(panes?.map((pane) => pane.subtitle)).toEqual(["p1", "p2", "p1", "p1"]);
      useWorkspaceFocusedThreadStore.getState().setSidebarThreadKeys([]);
      data.threads = data.threads.map((t) => ({ ...t, group: { id: "new", name: "New" } }));
      await render(mode);
      expect(positions()).toEqual(original);
      expect(panes?.some((pane) => pane.laneGroup !== undefined)).toBe(false);
    } finally {
      data.threads = threads;
    }
  },
);

it("uses sidebar order for groups and members even when activity order disagrees", async () => {
  const initial = data.threads;
  try {
    data.threads = initial.map((t) =>
      t.id === "two" ? { ...t, group: { id: "other", name: "Other" } } : t,
    );
    await render("group-rows");
    const keys = ["two", "three", "one"].map((thread) =>
      scopedThreadKey(scopeThreadRef("e" as EnvironmentId, thread as ThreadId)),
    );
    const publish = useWorkspaceFocusedThreadStore.getState().setSidebarThreadKeys;
    await act(() => publish(keys));
    expect(positions()).toEqual([
      [id("two"), 0, 0],
      [id("three"), 1, 0],
      [id("one"), 1, 1],
    ]);
    const prev = useWorkspaceFocusedThreadStore.getState().sidebarThreadKeys;
    await act(() => publish([...keys]));
    expect(useWorkspaceFocusedThreadStore.getState().sidebarThreadKeys).toBe(prev);
    await render("group-columns");
    expect(positions()).toEqual([
      [id("two"), 0, 0],
      [id("three"), 0, 1],
      [id("one"), 1, 1],
    ]);
  } finally {
    data.threads = initial;
  }
});

it("orders the visible part of a filtered list and retains off-list chats", async () => {
  const key = scopedThreadKey(scopeThreadRef("e" as EnvironmentId, "three" as ThreadId));
  useWorkspaceFocusedThreadStore.getState().setSidebarThreadKeys([key]);
  await render("group-rows");
  expect(positions()).toEqual([
    [id("three"), 0, 0],
    [id("one"), 0, 1],
    [id("two"), 1, 0],
  ]);
});

it.each(["group-rows", "group-columns"] as const)(
  "keeps a new draft tab in the second chat's slot through switching and sending in %s",
  async (mode) => {
    await render(mode);
    const original = positions();
    const active = original.map(([name, ...rest]) => [
      name === id("three") ? id("fresh") : name,
      ...rest,
    ]);
    const initial = data.threads;
    try {
      drafts = [
        {
          environmentId: "e",
          projectId: "p2",
          threadId: "fresh",
          draftId: "d1",
          group: null,
        } as WorkspaceDraft,
      ];
      tabs = joinChat([], id("three"), id("fresh")).groups;
      await render(mode);
      expect(positions()).toEqual(active);
      expect(panes?.find((p) => p.paneId === id("fresh"))?.surfaceKind).toBe("draft");
      drafts = [{ ...drafts[0]!, group: data.threads[0]!.group! }];
      tabs = selectChatTab(tabs, id("three")).groups;
      await render(mode);
      expect(positions()).toEqual(original);
      tabs = selectChatTab(tabs, id("fresh")).groups;
      await render(mode);
      expect(positions()).toEqual(active);
      drafts = [];
      data.threads = [{ ...initial[2]!, id: "fresh", updatedAt: "4" }, ...initial];
      await render(mode);
      expect(positions()).toEqual(active);
      expect(panes?.find((p) => p.paneId === id("fresh"))?.surfaceKind).toBe("thread");
    } finally {
      data.threads = initial;
    }
  },
);

it("keeps a cross-group tab in its target cell after reordering tabs and reloading", async () => {
  tabs = joinChat([], id("three"), id("two")).groups;
  tabs = readChatTabGroups(JSON.parse(JSON.stringify(moveChatTab(tabs, id("two"), 0))));
  await render("group-rows");
  expect(panes?.find((p) => p.paneId === id("two"))?.laneGroup?.id).toBe("g");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("two"), 0, 1],
  ]);
  tabs = selectChatTab(tabs, id("three")).groups;
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("three"), 0, 1],
  ]);
});

it.each(["group-rows", "group-columns", "freeform"] as const)(
  "keeps the focused split and the rest of the layout through a tab round trip in %s",
  async (mode) => {
    await render(mode);
    const original = placePaneInSplit(currentLayout(), id("three"), {
      anchorPaneId: id("one"),
      position: "below",
    });
    tabs = joinChat([], id("three"), id("fresh")).groups;
    drafts = [
      { environmentId: "e", projectId: "p2", threadId: "fresh", draftId: "d1" } as WorkspaceDraft,
    ];
    await render(mode);
    const swapped = replacePane(original, id("three"), id("fresh"));
    const updated = reconcilePaneLayout(currentLayout(), swapped, id("fresh"), 0, mode);
    assertOnirigiriLayout(updated);
    expect(updated.columns).toEqual(swapped.columns);
    expect(updated.cursor).toEqual(original.cursor);
    tabs = selectChatTab(tabs, id("three")).groups;
    await render(mode);
    const restored = reconcilePaneLayout(
      currentLayout(),
      replacePane(updated, id("fresh"), id("three")),
      id("three"),
      0,
      mode,
    );
    assertOnirigiriLayout(restored);
    expect(restored.columns).toEqual(original.columns);
    expect(restored.cursor).toEqual(original.cursor);
  },
);

it.each(["freeform", "group-rows"] as const)(
  "restores a %s split after switching tabs in a different layout",
  async (mode) => {
    tabs = joinChat(joinChat([], id("one"), id("two")).groups, id("two"), id("three")).groups;
    drafts = [
      {
        environmentId: "e",
        projectId: "p1",
        threadId: "fresh",
        draftId: "d1",
        group: { id: "g", name: "Design" },
      } as WorkspaceDraft,
    ];
    await render(mode);
    const saved = placePaneInSplit(currentLayout(), id("three"), {
      anchorPaneId: id("fresh"),
      position: "below",
    });
    tabs = selectChatTab(tabs, id("two")).groups;
    await render(mode);
    const fresh = currentLayout();
    const restored = reconcilePaneLayout(
      fresh,
      restoreChatTabSlots(saved, tabs, fresh),
      undefined,
      0,
      mode,
    );
    assertOnirigiriLayout(restored);
    expect(restored.columns.map((column) => column.cells.map((cell) => cell.paneId))).toEqual([
      [id("fresh"), id("two")],
    ]);
    expect(restored.cursor).toEqual(saved.cursor);
  },
);

it("keeps one visible tab when the host or selected thread is unavailable", async () => {
  tabs = joinChat([], id("missing"), id("three")).groups;
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("three"), 0, 1],
    [id("two"), 1, 0],
  ]);
  tabs = joinChat(joinChat([], id("one"), id("three")).groups, id("three"), id("missing")).groups;
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("two"), 1, 0],
  ]);
});

it("keeps a draft host's position when a tab from another group is selected", async () => {
  drafts = [
    { environmentId: "e", projectId: "p1", threadId: "fresh", draftId: "d1" } as WorkspaceDraft,
  ];
  tabs = joinChat([], id("fresh"), id("three")).groups;
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("three"), 1, 0],
    [id("two"), 1, 1],
  ]);
  tabs = selectChatTab(tabs, id("fresh")).groups;
  await render("group-rows");
  expect(positions()).toEqual([
    [id("one"), 0, 0],
    [id("fresh"), 1, 0],
    [id("two"), 1, 1],
  ]);
});

it("hides settled threads by default and shows them when explicitly reopened or unsettled", async () => {
  data.threads = [
    { ...data.threads[0]!, settledOverride: null },
    { ...data.threads[1]!, settledOverride: "settled" },
    { ...data.threads[2]!, settledOverride: null },
  ];
  await render("freeform");
  expect(panes!.map((pane) => pane.paneId)).toEqual([id("one"), id("three")]);

  openedSettled = new Set([id("two")]);
  await render("freeform");
  expect(panes!.map((pane) => pane.paneId)).toContain(id("two"));

  openedSettled = new Set();
  data.threads = data.threads.map((thread) =>
    thread.id === "two" ? { ...thread, settledOverride: "active" } : thread,
  );
  await render("freeform");
  expect(panes!.map((pane) => pane.paneId)).toContain(id("two"));
});
