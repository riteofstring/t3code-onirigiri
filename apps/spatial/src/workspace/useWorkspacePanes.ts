import type { OnirigiriPaneDefinition } from "@riteofstring/onirigiri";
import { useAtomValue } from "@effect/atom-react";
import {
  reconcileWorkspaceLayout,
  type LiveWorkspace,
  type WorkspaceLayout,
} from "@riteofstring/onirigiri-t3";
import type { EnvironmentId, ProjectId, ThreadGroup, ThreadId } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { DraftId } from "@t3tools/web/src/composerDraftStore";
import { useMemo, useState } from "react";

import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useSidebarProjectGroups } from "@t3tools/web/src/hooks/useSidebarProjectGroups";
import { useWorkspaceFocusedThreadStore } from "@t3tools/web/src/workspaceFocusedThreadStore";
import { environmentCatalog } from "@t3tools/web/src/connection/catalog";
import { isHostedStaticApp } from "@t3tools/web/src/hostedPairing";
import { isLocalEnvironmentDisabled } from "@t3tools/web/src/localEnvironment";
import {
  useAllEnvironmentShellsBootstrapped,
  useProjects,
  useQuietThreadShells,
} from "@t3tools/web/src/state/entities";
import { usePrimaryEnvironmentId } from "@t3tools/web/src/state/environments";

import { isStripMode, usesSidebarGroups } from "./workspaceLayout";
import type { ChatTabGroups } from "./chatTabs";
import type { ToolPane } from "./useToolPanes";

export interface ThreadPaneData {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

export interface WorkspaceDraft {
  readonly draftId: DraftId;
  readonly group?: ThreadGroup | null;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
}

export type WorkspaceLayoutMode =
  | "rows"
  | "freeform"
  | "strip"
  | "group-rows"
  | "group-columns"
  | "group-strip";

const FREEFORM = "freeform";
const UNGROUPED = "ungrouped";
const groupKey = (group?: ThreadGroup | null) => (group ? `group:${group.id}` : UNGROUPED);

export function draftPaneId(draft: { environmentId: string; threadId: string }) {
  return threadPaneId(draft.environmentId, draft.threadId);
}

export function threadPaneId(environmentId: string, threadId: string) {
  return `thread:${environmentId}:${threadId}`;
}

function scopedKey(environmentId: string, id: string) {
  return `${environmentId}:${id}`;
}

export type WorkspacePaneDefinition = OnirigiriPaneDefinition & {
  readonly laneGroup?: ThreadGroup | null;
};

export function useWorkspacePanes(
  layoutMode: WorkspaceLayoutMode,
  toolPanes: readonly ToolPane[],
  dismissedPaneIds: ReadonlySet<string>,
  drafts: readonly WorkspaceDraft[] = [],
  chatTabs: ChatTabGroups = [],
): readonly WorkspacePaneDefinition[] | null {
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  const catalogReady = useAtomValue(environmentCatalog.catalogValueAtom).isReady;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [localEnvironmentDisabled] = useState(isLocalEnvironmentDisabled);
  const catalogRegistered =
    catalogReady &&
    (isHostedStaticApp() || localEnvironmentDisabled || primaryEnvironmentId !== null);
  const threads = useQuietThreadShells();
  const projects = useProjects();
  const groups = useSidebarProjectGroups();
  const grouped = usesSidebarGroups(layoutMode);
  const freeform = layoutMode === "freeform";

  const sidebarKeys = useWorkspaceFocusedThreadStore((state) =>
    grouped ? state.sidebarThreadKeys : null,
  );
  const projectRow = useMemo(() => {
    if (freeform) return () => FREEFORM;
    const groupByProject = new Map(
      groups.flatMap((group) =>
        group.memberProjectRefs.map(
          (ref) => [scopedKey(ref.environmentId, ref.projectId), group.projectKey] as const,
        ),
      ),
    );
    return (item: ProjectItem) => groupByProject.get(scopedKey(item.environmentId, item.projectId));
  }, [freeform, groups]);
  const live = useMemo((): LiveWorkspace | null => {
    if (!bootstrapped || !catalogRegistered) return null;
    const ranks = new Map(sidebarKeys?.map((key, i) => [key, i]));
    const liveThreads = threads
      .flatMap((thread) => {
        const projectId = projectRow(thread);
        return projectId
          ? [
              {
                id: scopedKey(thread.environmentId, thread.id),
                rank: grouped
                  ? (ranks.get(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))) ??
                    Infinity)
                  : Infinity,
                updatedAt: thread.updatedAt,
                projectId: grouped ? groupKey(thread.group) : projectId,
                archived: thread.archivedAt !== null,
              },
            ]
          : [];
      })
      .sort((a, b) => a.rank - b.rank || b.updatedAt.localeCompare(a.updatedAt))
      .map(({ id, projectId, archived }) => ({ id, projectId, archived }));
    if (freeform) return { projects: [{ id: FREEFORM }], threads: liveThreads };
    const lanes = grouped
      ? [
          ...new Set(
            liveThreads.filter((thread) => !thread.archived).map((thread) => thread.projectId),
          ),
        ]
      : groups.map((group) => group.projectKey);
    return { projects: lanes.map((id) => ({ id })), threads: liveThreads };
  }, [
    bootstrapped,
    catalogRegistered,
    freeform,
    grouped,
    groups,
    projectRow,
    sidebarKeys,
    threads,
  ]);

  const liveKey = useMemo(() => (live ? JSON.stringify(live) : null), [live]);
  const [arrangement, setArrangement] = useState<{
    liveKey: string | null;
    layout: WorkspaceLayout | null;
  }>({ liveKey: null, layout: null });
  if (arrangement.liveKey !== liveKey) {
    setArrangement({
      liveKey,
      layout: live
        ? reconcileWorkspaceLayout(
            grouped ? { rows: [] } : (arrangement.layout ?? { rows: [] }),
            live,
          )
        : null,
    });
  }

  return useMemo(() => {
    if (!arrangement.layout) return null;
    const groupOrder = new Map(groups.map((group, index) => [group.projectKey, index]));
    const layout = arrangement.layout;
    const threadByKey = new Map(
      threads.map((thread) => [scopedKey(thread.environmentId, thread.id), thread]),
    );
    const titleByGroup = new Map(groups.map((group) => [group.projectKey, group.displayName]));
    const titleByProject = new Map(
      projects.map((project) => [scopedKey(project.environmentId, project.id), project.title]),
    );
    const toolPanesByThread = new Map<string, ToolPane[]>();
    for (const tool of toolPanes) {
      const key = scopedKey(tool.environmentId, tool.threadId);
      toolPanesByThread.set(key, [...(toolPanesByThread.get(key) ?? []), tool]);
    }
    const subtitle = (item: ProjectItem, rowId: string) => {
      if (grouped) return item.group?.name ?? "Ungrouped";
      if (freeform) return titleByProject.get(scopedKey(item.environmentId, item.projectId)) ?? "";
      return titleByGroup.get(rowId) ?? "";
    };
    const draftPanes = draftsByRow(drafts, grouped, projectRow, subtitle);
    const draftPaneIds = new Set(drafts.map((draft) => draftPaneId(draft)));
    const rowProjects = new Set(layout.rows.map((row) => row.projectId));
    const ordered = [
      ...layout.rows,
      ...[...draftPanes.keys()]
        .filter((projectId) => !rowProjects.has(projectId))
        .map((projectId) => ({ projectId, panes: [] })),
    ];
    if (grouped)
      ordered.sort((a, b) => Number(a.projectId === UNGROUPED) - Number(b.projectId === UNGROUPED));
    else if (!freeform)
      ordered.sort(
        (a, b) =>
          (groupOrder.get(a.projectId) ?? Infinity) - (groupOrder.get(b.projectId) ?? Infinity),
      );
    const allRows = ordered.map((row) => [
      ...(draftPanes.get(row.projectId) ?? []),
      ...row.panes.flatMap((pane) => {
        const thread = threadByKey.get(pane.threadId);
        if (!thread) return [];
        const data: ThreadPaneData = { environmentId: thread.environmentId, threadId: thread.id };
        const paneId = threadPaneId(thread.environmentId, thread.id);
        if (draftPaneIds.has(paneId)) return [];
        const threadPane = {
          paneId,
          surfaceId: `surface:${paneId}`,
          surfaceKind: "thread",
          title: thread.title,
          subtitle: subtitle(thread, row.projectId),
          data,
        };
        const added = toolPanesByThread.get(pane.threadId) ?? [];
        return [
          ...(dismissedPaneIds.has(paneId) ? [] : [threadPane]),
          ...added.map((tool) =>
            toolPaneDefinition(
              tool,
              tool.kind !== "empty"
                ? thread.title
                : (titleByProject.get(
                    scopedKey(tool.environmentId, tool.projectId ?? thread.projectId),
                  ) ??
                    titleByGroup.get(row.projectId) ??
                    ""),
            ),
          ),
        ];
      }),
    ]);
    const projected = placeChatTabs(allRows, chatTabs);
    const rows = grouped
      ? withLaneGroups(projected, ordered, threads, drafts)
      : projected.filter((row) => row.length > 0);
    const planes = isStripMode(layoutMode)
      ? [rows.flat()]
      : freeform
        ? freeformRows(rows.flat())
        : rows;
    const panes = planes.flatMap((plane, planeIndex) =>
      plane.map((pane, slotIndex) =>
        layoutMode === "group-columns"
          ? { ...pane, planeIndex: slotIndex, slotIndex: planeIndex }
          : { ...pane, planeIndex, slotIndex },
      ),
    );
    return panes;
  }, [
    arrangement.layout,
    chatTabs,
    dismissedPaneIds,
    drafts,
    freeform,
    grouped,
    groups,
    layoutMode,
    projectRow,
    projects,
    threads,
    toolPanes,
  ]);
}

function freeformRows(panes: OnirigiriPaneDefinition[]) {
  const width = Math.ceil(Math.sqrt(panes.length));
  const rows = [];
  for (let start = 0; start < panes.length; start += width)
    rows.push(panes.slice(start, start + width));
  return rows;
}

function withLaneGroups(
  rows: OnirigiriPaneDefinition[][],
  order: readonly { projectId: string }[],
  threads: ReturnType<typeof useQuietThreadShells>,
  drafts: readonly WorkspaceDraft[],
) {
  const byKey = new Map<string, ThreadGroup>();
  for (const thread of threads) if (thread.group) byKey.set(groupKey(thread.group), thread.group);
  for (const draft of drafts)
    if (draft.group && !byKey.has(groupKey(draft.group)))
      byKey.set(groupKey(draft.group), draft.group);
  return rows.flatMap((row, index) => {
    if (!row.length) return [];
    const laneGroup = byKey.get(order[index]!.projectId) ?? null;
    return [row.map((pane) => ({ ...pane, laneGroup }))];
  });
}

function placeChatTabs(rows: OnirigiriPaneDefinition[][], groups: ChatTabGroups) {
  if (!groups.length) return rows;
  const byId = new Map<string, OnirigiriPaneDefinition>();
  for (const row of rows) row.forEach((pane) => byId.set(pane.paneId, pane));
  const slots = new Map<string, OnirigiriPaneDefinition | null>();
  for (const { tabs, activeId, hostId } of groups) {
    const active =
      byId.get(activeId) ?? byId.get(hostId) ?? tabs.map((tab) => byId.get(tab.id)).find(Boolean);
    if (!active) continue;
    for (const tab of tabs) slots.set(tab.id, null);
    slots.set(byId.has(hostId) ? hostId : active.paneId, active);
  }
  return rows.map((row) => {
    const visible: OnirigiriPaneDefinition[] = [];
    for (const pane of row) {
      const replacement = slots.get(pane.paneId);
      if (replacement !== null) visible.push(replacement ?? pane);
    }
    return visible;
  });
}

type ProjectItem = WorkspaceDraft | EnvironmentThreadShell;

function draftsByRow(
  drafts: readonly WorkspaceDraft[],
  grouped: boolean,
  projectRow: (item: ProjectItem) => string | undefined,
  subtitle: (item: ProjectItem, rowId: string) => string,
) {
  const draftPanes = new Map<string, OnirigiriPaneDefinition[]>();
  for (const draft of drafts) {
    const projectKey = grouped
      ? groupKey(draft.group)
      : (projectRow(draft) ?? `draft-project:${draft.environmentId}:${draft.projectId}`);
    const paneId = draftPaneId(draft);
    draftPanes.set(projectKey, [
      ...(draftPanes.get(projectKey) ?? []),
      {
        paneId,
        surfaceId: `surface:${paneId}`,
        surfaceKind: "draft",
        title: "New thread",
        subtitle: subtitle(draft, projectKey),
        data: draft,
      },
    ]);
  }
  return draftPanes;
}

const TOOL_TITLES: Record<ToolPane["kind"], string> = {
  diff: "Diff",
  empty: "New pane",
  terminal: "Terminal",
  surface: "Pane",
};

function toolPaneDefinition(tool: ToolPane, subtitle: string) {
  return {
    paneId: tool.paneId,
    surfaceId: `surface:${tool.paneId}:${tool.kind}`,
    surfaceKind: tool.kind,
    title:
      tool.kind === "surface" && tool.surface
        ? toolSurfaceTitle(tool.surface)
        : TOOL_TITLES[tool.kind],
    subtitle,
    data: tool,
  };
}

export function toolSurfaceTitle(surface: NonNullable<ToolPane["surface"]>): string {
  switch (surface.kind) {
    case "preview":
      return "Browser";
    case "terminal":
      return "Terminal";
    case "diff":
      return "Diff";
    case "files":
      return "Files";
    case "file":
      return surface.relativePath.split("/").at(-1) ?? surface.relativePath;
    case "pull-request":
      return `Pull request #${surface.number}`;
    case "pull-requests":
      return "Linked pull requests";
    case "lineage":
      return "Lineage";
    case "thread":
      return "Side chat";
    case "linked-thread":
      return "Linked chat";
    case "subagents":
      return "Subagents";
    case "issue":
      return `Issue ${surface.key}`;
    case "workflow-run":
      return surface.title;
    case "device":
      return surface.title ?? surface.target?.name ?? "Device";
  }
}
