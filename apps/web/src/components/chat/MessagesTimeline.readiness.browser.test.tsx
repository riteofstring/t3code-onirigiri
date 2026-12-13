import {
  v2Now,
  v2Projection,
  v2ThreadShell,
} from "../../../../../packages/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { RegistryContext } from "@effect/atom-react";
import type { LegendListRef } from "@legendapp/list/react";
import type { EnvironmentThreadState } from "@t3tools/client-runtime/state/threads";
import {
  CheckpointRef,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
  RunId,
  type EditorId,
  type OrchestrationProjectShell,
  type OrchestrationV2ShellSnapshot,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import * as Option from "effect/Option";
import { AsyncResult, AtomRegistry } from "effect/reactivity";
import { createRef, Profiler, type ComponentProps, type ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";

import { act, render, stubGlobal } from "../../../test/render";
import { useThreadProjection } from "../../state/entities";
import { MessagesTimeline } from "./MessagesTimeline";

const fixture = vi.hoisted(() => ({
  onListLoad: undefined as (() => void) | undefined,
  timelineRender: vi.fn(),
  menu: vi.fn().mockResolvedValue("editor:vscode"),
  openInEditor: vi.fn().mockResolvedValue({ _tag: "Success" }),
}));

const atoms = await vi.hoisted(async () => {
  const { Atom, AsyncResult, AtomRegistry } = await import("effect/reactivity");
  const {
    createEnvironmentThreadDetailAtoms,
    createEnvironmentThreadShellAtoms,
    EMPTY_ENVIRONMENT_THREAD_STATE,
  } = await import("@t3tools/client-runtime/state/threads");
  const { createEnvironmentProjectAtoms } = await import("@t3tools/client-runtime/state/projects");
  const { mergeWithDefaultKeybindings } = await import("@t3tools/shared/keybindings");
  const snapshots = Atom.family((_id: EnvironmentId) =>
    Atom.make<OrchestrationV2ShellSnapshot | null>(null).pipe(Atom.keepAlive),
  );
  const detail = Atom.family((_key: string) =>
    Atom.make<AsyncResult.AsyncResult<EnvironmentThreadState, Error>>(
      AsyncResult.success(EMPTY_ENVIRONMENT_THREAD_STATE),
    ).pipe(Atom.keepAlive),
  );
  const input = {
    snapshotAtom: snapshots,
    shellStateAtom: () => Atom.make({ status: "live" as const, removedAt: new Map() }),
    threadFamilyAtom: () => Atom.make(AsyncResult.initial()),
    catalogValueAtom: Atom.make({ isReady: true, entries: new Map() }),
    connectionPhaseAtom: () => Atom.make("connected" as const),
    hiddenThreadTagsAtom: () => Atom.make(null),
    threadGroupsEnabledAtom: () => Atom.make(false),
  };
  return {
    registry: AtomRegistry.make(),
    snapshots,
    detail,
    emptyDetail: EMPTY_ENVIRONMENT_THREAD_STATE,
    shells: createEnvironmentThreadShellAtoms(input),
    projects: createEnvironmentProjectAtoms(input),
    details: createEnvironmentThreadDetailAtoms((environmentId, threadId) =>
      detail(`${environmentId}:${threadId}`),
    ),
    configs: Atom.family((_id: EnvironmentId | null) =>
      Atom.make({
        availableEditors: ["vscode"] as EditorId[],
        shellRevealInFileManager: false,
        environment: { platform: { os: "linux" } },
      }).pipe(Atom.keepAlive),
    ),
    keybindings: Atom.make(mergeWithDefaultKeybindings([])),
    unusedBoolean: Atom.make(false),
    unusedConfigs: Atom.make(new Map()),
  };
});

vi.mock(import("../../state/threads"), async (original) => ({
  ...(await original()),
  environmentThreadShells: atoms.shells,
  environmentThreadDetails: atoms.details,
}));
vi.mock(import("../../state/projects"), async (original) => ({
  ...(await original()),
  environmentProjects: atoms.projects,
}));
vi.mock(import("../../state/shell"), async (original) => ({
  ...(await original()),
  environmentSnapshotAtom: atoms.snapshots as never,
  allEnvironmentShellsBootstrappedAtom: atoms.unusedBoolean as never,
  allEnvironmentProjectSnapshotsReadyAtom: atoms.unusedBoolean as never,
  shellEnvironment: { openInEditor: {} } as never,
}));
vi.mock(import("../../state/server"), async (original) => ({
  ...(await original()),
  serverEnvironment: {
    configValueAtom: atoms.configs,
    settingsValueAtom: () => atoms.unusedBoolean,
  } as never,
  environmentServerConfigsAtom: atoms.unusedConfigs as never,
  primaryServerKeybindingsAtom: atoms.keybindings as never,
}));
vi.mock("../../rpc/atomRegistry", () => ({
  get appAtomRegistry() {
    return atoms.registry;
  },
  subscribeAtomChanges: () => () => {},
}));
vi.mock(import("../../state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => fixture.openInEditor) as never,
}));
vi.mock(import("../../localApi"), async (original) => ({
  ...(await original()),
  readLocalApi: (() => ({ contextMenu: { show: fixture.menu } })) as never,
}));
vi.mock(import("../../lib/openPullRequestLink"), async (original) => ({
  ...(await original()),
  useOpenPrLink: (() => undefined) as never,
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useClientSettings: ((select: (settings: typeof DEFAULT_CLIENT_SETTINGS) => unknown) =>
    select(DEFAULT_CLIENT_SETTINGS)) as never,
}));
vi.mock("../ChatMarkdown", () => ({
  default: ({ text }: { text: string }) => <p>{text}</p>,
  ChatMarkdownAssetImage: () => null,
}));
vi.mock("@legendapp/list/react", () => ({
  LegendList: (props: {
    data: Array<{ id: string }>;
    renderItem: (input: { item: { id: string } }) => ReactNode;
    ListHeaderComponent?: ReactNode;
    ListFooterComponent?: ReactNode;
    onLoad?: () => void;
  }) => {
    fixture.onListLoad = props.onLoad;
    return (
      <div>
        {props.ListHeaderComponent}
        {props.data.map((item) => (
          <div key={item.id}>{props.renderItem({ item })}</div>
        ))}
        {props.ListFooterComponent}
      </div>
    );
  },
}));
const LOCAL = EnvironmentId.make("local");
const REMOTE = EnvironmentId.make("remote");
const THREAD = ThreadId.make("thread");
const PROJECT = ProjectId.make("project");
const TURN = RunId.make("turn");
const MESSAGE = MessageId.make("assistant");
const DATE = "2026-10-15T00:00:00.000Z";
const FILE = "packages/app/src/index.ts";
let registry: AtomRegistry.AtomRegistry;

function shell(overrides: Partial<OrchestrationV2ThreadShell> = {}): OrchestrationV2ThreadShell {
  return {
    ...v2ThreadShell,
    id: THREAD,
    projectId: PROJECT,
    title: "Thread",
    lineage: { ...v2ThreadShell.lineage, rootThreadId: THREAD },
    ...overrides,
  };
}

function thread(
  overrides: Partial<OrchestrationV2ThreadProjection["thread"]> = {},
): OrchestrationV2ThreadProjection {
  return {
    ...v2Projection,
    thread: {
      ...v2Projection.thread,
      id: THREAD,
      projectId: PROJECT,
      title: "Thread",
      lineage: { ...v2Projection.thread.lineage, rootThreadId: THREAD },
      ...overrides,
    },
  };
}

function project(environmentId = LOCAL): OrchestrationProjectShell {
  return {
    id: PROJECT,
    title: PROJECT,
    workspaceRoot: `/workspace/${environmentId}/packages/app`,
    repositoryIdentity: {
      canonicalKey: `${environmentId}/${PROJECT}`,
      locator: {
        source: "git-remote",
        remoteName: "origin",
        remoteUrl: "https://example.test/repo",
      },
      rootPath: `/workspace/${environmentId}`,
    },
    defaultModelSelection: null,
    scripts: [],
    createdAt: DATE,
    updatedAt: DATE,
  };
}

function publishShells(threads: readonly OrchestrationV2ThreadShell[], environmentId = LOCAL) {
  registry.set(atoms.snapshots(environmentId), {
    schemaVersion: 1,
    snapshotSequence: 1,
    archivedThreads: [],
    projects: [project(environmentId)],
    threads,
  });
}

function publishDetail(value: OrchestrationV2ThreadProjection | null, environmentId = LOCAL) {
  registry.set(
    atoms.detail(`${environmentId}:${THREAD}`),
    AsyncResult.success(
      value === null
        ? atoms.emptyDetail
        : { ...atoms.emptyDetail, data: Option.some(value), status: "live", error: Option.none() },
    ),
  );
}

function DetailWitness({ environmentId }: { environmentId: EnvironmentId }) {
  const value = useThreadProjection({ environmentId, threadId: THREAD });
  return (
    <output>{value?.projection.messages.at(-1)?.text ?? value?.projection.thread.title}</output>
  );
}

function props(environmentId = LOCAL): ComponentProps<typeof MessagesTimeline> {
  return {
    isWorking: false,
    runs: [],
    onAnchorSizeChanged: () => {},
    activeTurnStartedAt: null,
    onOpenThread: () => {},
    onForkFromRun: async () => {},
    listRef: createRef<LegendListRef | null>(),
    latestRun: { runId: TURN, status: "completed", startedAt: DATE, completedAt: DATE },
    runningRunId: null,
    timelineEntries: [
      {
        id: "assistant-entry",
        kind: "message",
        createdAt: DATE,
        message: {
          id: MESSAGE,
          role: "assistant",
          text: "Updated the file.",
          runId: TURN,
          createdAt: DATE,
          updatedAt: DATE,
          streaming: false,
        },
      },
    ],
    turnDiffSummaries: [
      {
        runId: TURN,
        checkpointTurnCount: 1,
        checkpointRef: CheckpointRef.make("checkpoint"),
        status: "ready",
        files: [{ path: FILE, kind: "modified", additions: 2, deletions: 1 }],
        assistantMessageId: MESSAGE,
        completedAt: DATE,
      },
    ],
    routeThreadKey: `${environmentId}:${THREAD}`,
    supportsConversationRollback: false,
    onRevertToTurnCount: () => {},
    isRevertingCheckpoint: false,
    onImageExpand: () => {},
    activeThreadEnvironmentId: environmentId,
    markdownCwd: undefined,
    resolvedTheme: "light",
    timestampFormat: "locale",
    workspaceRoot: `/workspace/${environmentId}/packages/app`,
    anchorMessageId: null,
    onAnchorReady: () => {},
    contentInsetEndAdjustment: 0,
    emptyPlaceholderInset: 0,
    liveFollowEnabled: true,
    onIsAtEndChange: () => {},
  };
}

const timeline = (value: ComponentProps<typeof MessagesTimeline>) => (
  <RegistryContext value={registry}>
    <Profiler id="timeline" onRender={fixture.timelineRender}>
      <MessagesTimeline {...value} />
    </Profiler>
    <DetailWitness environmentId={value.activeThreadEnvironmentId} />
  </RegistryContext>
);

function prepare(): Disposable {
  atoms.registry.dispose();
  registry = AtomRegistry.make();
  atoms.registry = registry;
  fixture.timelineRender.mockClear();
  fixture.menu.mockClear();
  fixture.openInEditor.mockClear();
  const stubs = [
    stubGlobal("requestAnimationFrame", () => 0),
    stubGlobal("cancelAnimationFrame", () => {}),
    stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    ),
    stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    })),
  ];
  for (const environmentId of [LOCAL, REMOTE]) {
    publishShells([shell()], environmentId);
    publishDetail(thread(), environmentId);
  }
  return {
    [Symbol.dispose]() {
      registry.dispose();
      for (const stub of stubs.toReversed()) stub[Symbol.dispose]();
    },
  };
}

it("holds a populated timeline until the native list is ready and releases readiness when unmounted", async () => {
  using _fixture = prepare();
  const onReadyChange = vi.fn();
  const value = { ...props(), onReadyChange };
  await using screen = await render(timeline(value));
  expect(onReadyChange).toHaveBeenLastCalledWith(false, value.routeThreadKey);
  await act(() => fixture.onListLoad?.());
  expect(onReadyChange).toHaveBeenLastCalledWith(true, value.routeThreadKey);
  await screen.unmount();
  expect(onReadyChange).toHaveBeenLastCalledWith(false, value.routeThreadKey);
});

it("reports an empty timeline ready and waits for a newly mounted list after messages arrive", async () => {
  using _fixture = prepare();
  const onReadyChange = vi.fn();
  const value = props();
  await using screen = await render(
    timeline({
      ...value,
      onReadyChange,
      timelineEntries: [],
      turnDiffSummaries: [],
      latestRun: null,
    }),
  );
  expect(onReadyChange).toHaveBeenLastCalledWith(true, value.routeThreadKey);
  await screen.rerender(timeline({ ...value, onReadyChange }));
  expect(onReadyChange).toHaveBeenLastCalledWith(false, value.routeThreadKey);
  await act(() => fixture.onListLoad?.());
  expect(onReadyChange).toHaveBeenLastCalledWith(true, value.routeThreadKey);
});
