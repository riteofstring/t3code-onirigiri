// @vitest-environment jsdom
import { DEFAULT_CLIENT_SETTINGS, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import { terminalSurface } from "@t3tools/web/src/rightPanelStore";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { ToolPaneView } from "./ToolPaneView";
import type { ToolPane } from "./useToolPanes";

const state = vi.hoisted(() => ({
  runTerminalCommand: vi.fn(),
  activateTerminal: vi.fn(),
  closeTerminal: vi.fn(),
  ready: [] as Array<() => void>,
}));

vi.mock("@riteofstring/onirigiri", () => ({ useOnirigiriPaneInteractive: () => true }));
vi.mock("@effect/atom-react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@effect/atom-react")>()),
  useAtomValue: () => null,
}));
vi.mock("@t3tools/web/src/browser/useOpenInSystemBrowser", () => ({
  useOpenInSystemBrowser: () => vi.fn(),
}));
vi.mock("@t3tools/web/src/state/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@t3tools/web/src/state/session")>()),
  readEnvironmentScope: () => true,
  useEnvironmentScope: () => true,
}));
vi.mock("@t3tools/web/src/components/RightPanelTabs", () => ({
  RightPanelEmptyState: () => null,
}));
vi.mock("@t3tools/web/src/components/chat/ThreadRelationshipsControl", () => ({
  ThreadRelationshipsPanel: () => null,
}));
vi.mock("@t3tools/web/src/components/pullRequest/PullRequestDetailPanel", () => ({
  PullRequestDetailPanel: () => null,
}));
vi.mock("@t3tools/web/src/components/pullRequest/ThreadPullRequestsPanel", () => ({
  ThreadPullRequestsPanel: () => null,
}));
vi.mock("@t3tools/web/src/components/ui/toast", () => ({
  toastManager: { add: vi.fn() },
}));
vi.mock("@t3tools/web/src/confirmDialog", () => ({
  requestConfirmDialog: async () => true,
}));
vi.mock("@t3tools/web/src/hooks/useSettings", () => ({
  ensureClientSettingsHydrated: async () => {},
  getClientSettings: () => DEFAULT_CLIENT_SETTINGS,
  useClientSettings: (select: (settings: typeof DEFAULT_CLIENT_SETTINGS) => unknown) =>
    select(DEFAULT_CLIENT_SETTINGS),
}));
vi.mock("@t3tools/web/src/editorPreferences", () => ({
  useOpenInPreferredEditor: () => () => undefined,
}));
vi.mock("@t3tools/web/src/composerDraftStore", () => ({
  useComposerDraftStore: (select: (store: { getDraftThreadByRef: () => null }) => unknown) =>
    select({ getDraftThreadByRef: () => null }),
}));
vi.mock("@t3tools/web/src/state/entities", () => ({
  useThreadShell: () => ({
    environmentId: "environment",
    projectId: "project",
    worktreePath: null,
  }),
  useQuietThreadShell: () => ({
    environmentId: "environment",
    projectId: "project",
    worktreePath: null,
  }),
  useProject: () => ({ workspaceRoot: "/repo" }),
  useThreadWorkspace: () => ({
    environmentId: "environment",
    projectId: "project",
    workspaceRoot: "/repo",
    worktreePath: null,
  }),
}));
vi.mock("@t3tools/web/src/state/terminalSessions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@t3tools/web/src/state/terminalSessions")>();
  const { EMPTY_TERMINAL_SESSION_STATE } = await import("@t3tools/client-runtime/state/terminal");
  const { Atom } = await import("effect/reactivity");
  const sessionAtom = Atom.make(EMPTY_TERMINAL_SESSION_STATE);
  return {
    ...actual,
    attachedTerminalSessionAtom: () => sessionAtom,
    useKnownTerminalSessions: () => [
      { target: { terminalId: "one" }, state: { summary: { label: "Build" } } },
      { target: { terminalId: "two" }, state: { summary: { label: "Tests" } } },
      { target: { terminalId: "three" }, state: { summary: { label: "Logs" } } },
    ],
  };
});
vi.mock("@t3tools/web/src/state/use-atom-command", () => ({
  useAtomCommand: () => state.runTerminalCommand,
}));
vi.mock("@t3tools/web/src/state/server", () => ({
  serverEnvironment: { configValueAtom: () => null },
}));
vi.mock("@t3tools/web/src/state/preview", () => ({ previewEnvironment: {} }));
vi.mock("@t3tools/web/src/state/terminal", () => ({
  terminalEnvironment: { metadata: () => null },
}));
vi.mock("@t3tools/web/src/previewStateStore", () => ({
  useThreadPreviewState: () => ({ serverEpoch: null }),
}));
vi.mock("@t3tools/web/src/surfaceNavigation", () => ({
  useSurfaceNavigation: () => ({
    activateTerminal: state.activateTerminal,
    closeTerminal: state.closeTerminal,
  }),
}));
vi.mock("./useToolPaneContext", () => ({
  useToolPaneContext: () => ({
    context: {
      files: {},
      terminal: { launchContext: null, focusRequestId: 0 },
      keybindings: compileResolvedKeybindingsConfig([]),
    },
    availability: {},
    cwd: "/repo",
    runtimeEnv: {},
  }),
}));
vi.mock("../../../../packages/terminal-ghostty/src/surface", () => ({
  GhosttyTerminalSurface: {
    create: (mount: HTMLElement) =>
      new Promise((resolve) => {
        state.ready.push(() => {
          const input = document.createElement("textarea");
          input.setAttribute("aria-label", "Terminal input");
          mount.append(input);
          resolve({
            input,
            setVisible: vi.fn(),
            setTheme: vi.fn(),
            setFont: vi.fn(),
            setSharedGrid: vi.fn(),
            resendSize: vi.fn(),
            resetAndWrite: vi.fn(),
            write: vi.fn(),
            clearSelection: vi.fn(),
            getSelection: () => "",
            getSelectionCellCount: () => 0,
            focus: () => input.focus(),
            dispose: () => input.remove(),
            isAtBottom: () => true,
            fit: vi.fn(),
            scrollToBottom: vi.fn(),
          });
        });
      }),
  },
}));

const splitPane: ToolPane = {
  paneId: "tool",
  kind: "surface",
  surface: { ...terminalSurface("one"), terminalIds: ["one", "two", "three"] },
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("thread"),
};

const paneControls = {
  maximized: false,
  addPane: vi.fn(),
  closePane: vi.fn(),
  toggleMaximized: vi.fn(),
};

let host: HTMLDivElement;
let root: Root;
let pane = splitPane;
let focused = true;

function render(nextFocused = focused) {
  focused = nextFocused;
  root.render(
    <>
      <ToolPaneView
        pane={pane}
        title="Terminal"
        subtitle="Thread one"
        controls={paneControls}
        focused={focused}
        visible
        onNavigate={() => false}
        onFocusThread={() => {}}
        onStartChat={() => {}}
        onSelectProject={() => {}}
        onDismissDeviceSetup={() => {}}
        isPresent={() => true}
      />
      <textarea aria-label="Chat composer" />
    </>,
  );
}

async function openSplit() {
  await act(() => render());
  await vi.waitFor(
    async () => {
      await act(async () => {});
      expect(state.ready).toHaveLength(3);
    },
    { timeout: 15_000 },
  );
  await act(async () => {
    for (const ready of state.ready) ready();
  });
  const input = host.querySelector<HTMLTextAreaElement>('[aria-label="Terminal input"]')!;
  expect(document.activeElement).toBe(input);
  return input;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  state.runTerminalCommand.mockResolvedValue({ _tag: "Success" });
  pane = splitPane;
  focused = true;
  state.activateTerminal.mockImplementation(() => render());
  state.closeTerminal.mockImplementation((_ref, _surface, terminalId: string) => {
    pane = {
      ...splitPane,
      surface: {
        ...terminalSurface("one"),
        terminalIds: ["one", "two", "three"].filter((id) => id !== terminalId),
      },
    };
    render();
  });
  state.ready = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("heads the pane with its title and the add, maximize and close buttons", async () => {
  await act(() => render());
  const header = host.querySelector("[data-tool-pane-header]")!;
  expect(header.textContent).toBe("Thread one/Terminal");
  const buttons = [...header.querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
    "Add pane to the right",
    "Maximize pane",
    "Close pane",
  ]);
  for (const button of buttons) await act(async () => button.click());
  expect(paneControls.addPane).toHaveBeenCalledOnce();
  expect(paneControls.toggleMaximized).toHaveBeenCalledOnce();
  expect(paneControls.closePane).toHaveBeenCalledOnce();
});

it("returns focus to an already-selected terminal when its native sidebar tab is clicked", async () => {
  const input = await openSplit();
  const tab = [...host.querySelectorAll("button")].find(
    (element) => element.textContent === "Build",
  )!;
  await act(() => {
    tab.focus();
    tab.click();
  });
  expect(document.activeElement).toBe(input);
});

it("returns focus to the retained active terminal after another split closes", async () => {
  const input = await openSplit();
  const close = host.querySelector<HTMLButtonElement>('[aria-label="Close Logs"]')!;
  await act(async () => {
    close.focus();
    close.click();
  });
  expect(host.querySelectorAll('[aria-label="Terminal input"]')).toHaveLength(2);
  expect(document.activeElement).toBe(input);
});

it("does not reclaim focus on ordinary updates or while its pane is inactive", async () => {
  await openSplit();
  const composer = host.querySelector<HTMLTextAreaElement>('[aria-label="Chat composer"]')!;
  composer.focus();
  await act(() => render());
  expect(document.activeElement).toBe(composer);
  await act(() => render(false));
  expect(document.activeElement).toBe(composer);
});

it("puts the cursor in the terminal when its pane becomes active again", async () => {
  const input = await openSplit();
  const composer = host.querySelector<HTMLTextAreaElement>('[aria-label="Chat composer"]')!;
  await act(() => render(false));
  composer.focus();
  await act(() => render(true));
  expect(document.activeElement).toBe(input);
});

it("preserves the composer's focus when a split closes after its pane becomes inactive", async () => {
  let resolveClose!: (result: { _tag: "Success" }) => void;
  const closing = new Promise<{ _tag: "Success" }>((resolve) => {
    resolveClose = resolve;
  });
  state.runTerminalCommand.mockReturnValueOnce(closing);
  await openSplit();
  const close = host.querySelector<HTMLButtonElement>('[aria-label="Close Logs"]')!;
  await act(() => {
    close.focus();
    close.click();
  });
  await act(() => render(false));
  const composer = host.querySelector<HTMLTextAreaElement>('[aria-label="Chat composer"]')!;
  composer.focus();
  await act(async () => resolveClose({ _tag: "Success" }));
  expect(host.querySelectorAll('[aria-label="Terminal input"]')).toHaveLength(2);
  expect(document.activeElement).toBe(composer);
});
