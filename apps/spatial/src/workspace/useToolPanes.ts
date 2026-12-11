import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import {
  closeTab as closePaneTab,
  moveTab as movePaneTab,
  openTab as openPaneTab,
  rememberClosed,
  selectTab as selectPaneTab,
  stepTab as stepPaneTab,
  type PaneTabs,
} from "@riteofstring/onirigiri-t3";
import { useCallback, useMemo, useRef, useState } from "react";

import {
  readRightPanelSurface,
  terminalSurface,
  type PullRequestSurface,
  type RightPanelSurface,
} from "@t3tools/web/src/rightPanelStore";

import { isPaneTerminalId } from "@t3tools/web/src/terminalOwnership";

const STORAGE_KEY = "onirigiri-t3:tool-panes";
const HIDDEN_STORAGE_KEY = "onirigiri-t3:hidden-tool-panes";
const TOOL_PANE_PREFIX = "tool-";

export type ToolPaneKind = "empty" | "terminal" | "diff" | "surface";

export interface ToolPane {
  readonly paneId: string;
  readonly kind: ToolPaneKind;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId?: ProjectId;
  readonly terminalId?: string;
  readonly surface?: RightPanelSurface;
  readonly tabs?: readonly RightPanelSurface[];
}

const TABBED_SURFACE_KINDS: ReadonlySet<RightPanelSurface["kind"]> = new Set([
  "diff",
  "files",
  "file",
  "pull-request",
  "pull-requests",
  "lineage",
]);
const CLOSED_TAB_LIMIT = 20;

export function canHoldTabs(surface: RightPanelSurface | null | undefined) {
  return surface ? TABBED_SURFACE_KINDS.has(surface.kind) : false;
}

export type ClosedTab =
  | {
      readonly kind: "surface";
      readonly environmentId: EnvironmentId;
      readonly threadId: ThreadId;
      readonly surface: RightPanelSurface;
    }
  | { readonly kind: "chat"; readonly paneId: string };

function isToolPane(value: unknown): value is ToolPane {
  if (typeof value !== "object" || value === null) return false;
  const pane = value as Record<string, unknown>;
  const kindValid =
    pane.kind === "empty" ||
    pane.kind === "diff" ||
    (pane.kind === "surface" && readRightPanelSurface(pane.surface) !== null) ||
    (pane.kind === "terminal" &&
      typeof pane.terminalId === "string" &&
      isPaneTerminalId(pane.terminalId));
  return (
    kindValid &&
    typeof pane.paneId === "string" &&
    pane.paneId.startsWith(TOOL_PANE_PREFIX) &&
    typeof pane.environmentId === "string" &&
    typeof pane.threadId === "string" &&
    (pane.projectId === undefined || (pane.kind === "empty" && typeof pane.projectId === "string"))
  );
}

function readToolPanes(key = STORAGE_KEY): ToolPane[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(stored)) return [];
    const seen = new Set<string>();
    const pullRequests = new Map<string, PullRequestSurface>();
    return stored.flatMap((pane): ToolPane[] => {
      if (!isToolPane(pane) || seen.has(pane.paneId)) return [];
      seen.add(pane.paneId);
      if (pane.kind !== "surface") return [pane];
      const surface = readRightPanelSurface(pane.surface)!;
      const tabs = Array.isArray(pane.tabs)
        ? pane.tabs.flatMap((tab) => {
            const read = readRightPanelSurface(tab);
            return read && canHoldTabs(read) ? [read] : [];
          })
        : [];
      if (canHoldTabs(surface) && tabs.length > 1 && tabs.some((tab) => tab.id === surface.id))
        return [{ ...pane, surface, tabs }];
      if (surface.kind === "pull-request") {
        const key = JSON.stringify([pane.environmentId, pane.threadId, surface.id]);
        const existing = pullRequests.get(key);
        if (existing) {
          if (!existing.url && surface.url) existing.url = surface.url;
          return [];
        }
        pullRequests.set(key, surface);
      }
      const { tabs: _tabs, ...single } = pane;
      return [{ ...single, surface }];
    });
  } catch {
    return [];
  }
}

function writeToolPanes(panes: readonly ToolPane[], key = STORAGE_KEY) {
  try {
    if (key !== STORAGE_KEY && panes.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(panes));
  } catch {}
}

export function newToolResourceId(prefix: string) {
  return `${prefix}${Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(36)).join("-")}`;
}

export function useToolPanes() {
  const [toolPanes, setToolPanes] = useState(() => {
    const panes = readToolPanes();
    writeToolPanes(panes);
    return panes;
  });
  const currentRef = useRef(toolPanes);
  const opensAsTabsRef = useRef(false);
  const setOpensAsTabs = useCallback((enabled: boolean) => {
    opensAsTabsRef.current = enabled;
  }, []);
  const revisions = useRef(new Map<string, number>());
  const getUserActionRevision = useCallback(
    (thread: { environmentId: EnvironmentId; threadId: ThreadId }) =>
      revisions.current.get(JSON.stringify([thread.environmentId, thread.threadId])) ?? 0,
    [],
  );
  const recordUserAction = useCallback(
    (thread: { environmentId: EnvironmentId; threadId: ThreadId }) => {
      const key = JSON.stringify([thread.environmentId, thread.threadId]);
      revisions.current.set(key, (revisions.current.get(key) ?? 0) + 1);
    },
    [],
  );
  const listeners = useRef(new Set<() => void>());
  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);
  const update = useCallback((change: (panes: readonly ToolPane[]) => ToolPane[]) => {
    const next = change(currentRef.current);
    currentRef.current = next;
    writeToolPanes(next);
    setToolPanes(next);
    for (const listener of listeners.current) listener();
  }, []);
  const getPanes = useCallback(() => currentRef.current, []);
  const [initialHidden] = useState(() => {
    const visible = new Set(currentRef.current.map((pane) => pane.paneId));
    return readToolPanes(HIDDEN_STORAGE_KEY).filter((pane) => !visible.has(pane.paneId));
  });
  const hiddenRef = useRef<readonly ToolPane[]>(initialHidden);
  const getHiddenPanes = useCallback(() => hiddenRef.current, []);
  const setHidden = useCallback((next: readonly ToolPane[]) => {
    hiddenRef.current = next;
    writeToolPanes(next, HIDDEN_STORAGE_KEY);
  }, []);
  const isHidden = useCallback(
    (paneId: string) => hiddenRef.current.some((pane) => pane.paneId === paneId),
    [],
  );
  const hidePanes = useCallback(
    (paneIds: readonly string[]) => {
      const ids = new Set(paneIds);
      const leaving = currentRef.current.filter((pane) => ids.has(pane.paneId));
      if (leaving.length === 0) return;
      setHidden([
        ...hiddenRef.current.filter((pane) => !ids.has(pane.paneId)),
        ...leaving.filter((pane) => pane.kind !== "empty"),
      ]);
      update((panes) => panes.filter((pane) => !ids.has(pane.paneId)));
    },
    [setHidden, update],
  );
  const restorePanes = useCallback(
    (paneIds: readonly string[]) => {
      const ids = new Set(paneIds);
      const returning = hiddenRef.current.filter((pane) => ids.has(pane.paneId));
      if (returning.length === 0) return;
      setHidden(hiddenRef.current.filter((pane) => !ids.has(pane.paneId)));
      update((panes) => [
        ...panes,
        ...returning.filter((pane) => !panes.some((visible) => visible.paneId === pane.paneId)),
      ]);
    },
    [setHidden, update],
  );

  const addEmpty = useCallback(
    (thread: { environmentId: EnvironmentId; threadId: ThreadId }, afterPaneId: string | null) => {
      const pane: ToolPane = {
        paneId: newToolResourceId(TOOL_PANE_PREFIX),
        kind: "empty",
        ...thread,
      };
      update((current) => {
        const after = current.findIndex((existing) => existing.paneId === afterPaneId);
        const first = current.findIndex(
          (existing) =>
            existing.environmentId === thread.environmentId &&
            existing.threadId === thread.threadId,
        );
        const at = after !== -1 ? after + 1 : first !== -1 ? first : current.length;
        return [...current.slice(0, at), pane, ...current.slice(at)];
      });
      return pane.paneId;
    },
    [update],
  );

  const remove = useCallback(
    (paneId: string) => {
      update((current) => current.filter((pane) => pane.paneId !== paneId));
    },
    [update],
  );

  const openSurface = useCallback(
    (
      thread: { environmentId: EnvironmentId; threadId: ThreadId },
      surface: RightPanelSurface,
      afterPaneId: string | null,
      background = false,
    ) => {
      const belongs = (pane: ToolPane) =>
        pane.environmentId === thread.environmentId && pane.threadId === thread.threadId;
      const matches = (candidate: RightPanelSurface) =>
        candidate.id === surface.id ||
        (surface.kind === "terminal" &&
          candidate.kind === "terminal" &&
          candidate.terminalIds.includes(surface.resourceId));
      const hidden = hiddenRef.current.find(
        (pane) => belongs(pane) && toolPaneSurfaces(pane).some(matches),
      );
      if (hidden) restorePanes([hidden.paneId]);
      const current = currentRef.current;
      const existing = current.find(
        (pane) => belongs(pane) && toolPaneSurfaces(pane).some(matches),
      );
      const previousSurface = existing && toolPaneSurfaces(existing).find(matches);
      if (surface.kind === "terminal" && previousSurface?.kind === "terminal")
        surface = { ...previousSurface, activeTerminalId: surface.activeTerminalId };
      if (
        surface.kind === "pull-request" &&
        previousSurface?.kind === "pull-request" &&
        !surface.url
      )
        surface = previousSurface;
      if (
        surface.kind === "device" &&
        previousSurface?.kind === "device" &&
        previousSurface.title &&
        !surface.title
      )
        surface = { ...surface, title: previousSurface.title };
      const source = current.find((pane) => pane.paneId === afterPaneId && belongs(pane));
      const sourceSurface = source && toolPaneSurface(source);
      const replace =
        source &&
        (source.kind === "empty" ||
          (!existing &&
            ((sourceSurface?.kind === "preview" &&
              sourceSurface.resourceId === null &&
              surface.kind === "preview") ||
              (sourceSurface?.kind === "device" &&
                !sourceSurface.target &&
                surface.kind === "device") ||
              (!opensAsTabsRef.current &&
                (sourceSurface?.kind === "files" || sourceSurface?.kind === "file") &&
                surface.kind === "file"))));
      const tabHost =
        !existing && !replace && opensAsTabsRef.current && canHoldTabs(surface)
          ? source && canHoldTabs(sourceSurface)
            ? source
            : current.find((pane) => belongs(pane) && canHoldTabs(toolPaneSurface(pane)))
          : undefined;
      const host = existing ?? tabHost;
      const paneId =
        host?.paneId ?? (replace ? source.paneId : newToolResourceId(TOOL_PANE_PREFIX));
      const pane: ToolPane = host
        ? withTabs(
            host,
            previousSurface
              ? {
                  tabs: paneTabs(host).tabs.map((tab) =>
                    tab.id === previousSurface.id ? surface : tab,
                  ),
                  activeId: surface.id,
                }
              : background
                ? { ...openPaneTab(paneTabs(host), surface), activeId: paneTabs(host).activeId }
                : openPaneTab(paneTabs(host), surface),
          )
        : { ...thread, paneId, kind: "surface", surface };
      update((panes) => {
        if (host || replace)
          return panes.flatMap((entry) =>
            entry.paneId === paneId
              ? [pane]
              : replace && entry.paneId === source.paneId
                ? []
                : [entry],
          );
        const after = panes.findIndex((entry) => entry.paneId === afterPaneId && belongs(entry));
        const first = panes.findIndex(belongs);
        const at = after !== -1 ? after + 1 : first !== -1 ? first : panes.length;
        return [...panes.slice(0, at), pane, ...panes.slice(at)];
      });
      return paneId;
    },
    [restorePanes, update],
  );

  const changeTabs = useCallback(
    (
      paneId: string,
      change: (tabs: PaneTabs<RightPanelSurface>) => PaneTabs<RightPanelSurface>,
    ) => {
      update((panes) =>
        panes.map((pane) => {
          if (pane.paneId !== paneId || !pane.tabs) return pane;
          const next = change(paneTabs(pane));
          return next === paneTabs(pane) ? pane : withTabs(pane, next);
        }),
      );
    },
    [update],
  );
  const selectTab = useCallback(
    (paneId: string, surfaceId: string) =>
      changeTabs(paneId, (tabs) => selectPaneTab(tabs, surfaceId)),
    [changeTabs],
  );
  const stepTab = useCallback(
    (paneId: string, delta: 1 | -1) => {
      const pane = currentRef.current.find((entry) => entry.paneId === paneId);
      if (!pane?.tabs || pane.tabs.length < 2) return false;
      changeTabs(paneId, (tabs) => stepPaneTab(tabs, delta));
      return true;
    },
    [changeTabs],
  );
  const moveTab = useCallback(
    (paneId: string, surfaceId: string, index: number) =>
      changeTabs(paneId, (tabs) => movePaneTab(tabs, surfaceId, index)),
    [changeTabs],
  );
  const transferTab = useCallback(
    (fromPaneId: string, surfaceId: string, to: { paneId: string; index: number } | null) => {
      const current = currentRef.current;
      const source = current.find((entry) => entry.paneId === fromPaneId);
      const surface = source && toolPaneSurfaces(source).find((entry) => entry.id === surfaceId);
      if (!source || !surface) return null;
      const target = to && current.find((entry) => entry.paneId === to.paneId);
      if (to && (!target || !canTakeTab(source, target))) return null;
      const remaining = closePaneTab(paneTabs(source), surfaceId);
      const paneId = target?.paneId ?? newToolResourceId(TOOL_PANE_PREFIX);
      const moved: ToolPane = target
        ? withTabs(target, {
            tabs: (() => {
              const tabs = [...paneTabs(target).tabs];
              tabs.splice(Math.max(0, Math.min(tabs.length, to!.index)), 0, surface);
              return tabs;
            })(),
            activeId: surface.id,
          })
        : {
            paneId,
            kind: "surface",
            environmentId: source.environmentId,
            threadId: source.threadId,
            surface,
          };
      update((panes) => {
        const next = panes.flatMap((entry) => {
          if (entry.paneId === fromPaneId)
            return remaining === null ? [] : [withTabs(entry, remaining)];
          if (entry.paneId === paneId) return [moved];
          return [entry];
        });
        if (target) return next;
        const at = next.findIndex((entry) => entry.paneId === fromPaneId);
        return at === -1
          ? [...next, moved]
          : [...next.slice(0, at + 1), moved, ...next.slice(at + 1)];
      });
      return paneId;
    },
    [update],
  );
  const closedTabs = useRef<readonly ClosedTab[]>([]);
  const rememberClosedChat = useCallback((paneId: string) => {
    closedTabs.current = rememberClosed(
      closedTabs.current,
      { kind: "chat", paneId },
      CLOSED_TAB_LIMIT,
    );
  }, []);
  const closeTab = useCallback(
    (paneId: string, surfaceId: string) => {
      const hidden = isHidden(paneId);
      const pane = (hidden ? hiddenRef.current : currentRef.current).find(
        (entry) => entry.paneId === paneId,
      );
      const surface = pane && toolPaneSurfaces(pane).find((entry) => entry.id === surfaceId);
      if (!pane || !surface) return false;
      if (canHoldTabs(surface))
        closedTabs.current = rememberClosed(
          closedTabs.current,
          {
            kind: "surface",
            environmentId: pane.environmentId,
            threadId: pane.threadId,
            surface,
          },
          CLOSED_TAB_LIMIT,
        );
      const next = closePaneTab(paneTabs(pane), surfaceId);
      const change = (panes: readonly ToolPane[]) =>
        next === null
          ? panes.filter((entry) => entry.paneId !== paneId)
          : panes.map((entry) => (entry.paneId === paneId ? withTabs(entry, next) : entry));
      if (hidden) setHidden(change(hiddenRef.current));
      else update(change);
      return true;
    },
    [isHidden, setHidden, update],
  );
  const takeClosedTab = useCallback(() => {
    const entry = closedTabs.current.at(-1);
    closedTabs.current = closedTabs.current.slice(0, -1);
    return entry ?? null;
  }, []);

  const updateSurface = useCallback(
    (
      paneId: string,
      change: (surface: RightPanelSurface) => RightPanelSurface,
      surfaceId?: string,
    ) => {
      const changePanes = (panes: readonly ToolPane[]) =>
        panes.map((pane): ToolPane => {
          if (pane.paneId !== paneId) return pane;
          const surface = toolPaneSurface(pane);
          if (pane.tabs) {
            const tabs = pane.tabs.map((tab) =>
              tab.id === (surfaceId ?? surface?.id) ? change(tab) : tab,
            );
            const active = tabs[pane.tabs.findIndex((tab) => tab.id === surface?.id)];
            return { ...pane, tabs, surface: active ?? tabs[0]! };
          }
          return surface && (surfaceId === undefined || surface.id === surfaceId)
            ? { ...pane, kind: "surface", surface: change(surface) }
            : pane;
        });
      if (isHidden(paneId)) setHidden(changePanes(hiddenRef.current));
      else update(changePanes);
    },
    [isHidden, setHidden, update],
  );

  const attachEmpty = useCallback(
    (
      paneId: string,
      target: { environmentId: EnvironmentId; threadId: ThreadId; projectId?: ProjectId },
    ) => {
      update((panes) =>
        panes.map((pane) =>
          pane.paneId === paneId && pane.kind === "empty"
            ? { paneId, kind: "empty", ...target }
            : pane,
        ),
      );
    },
    [update],
  );

  const clearSurface = useCallback(
    (paneId: string, surfaceId: string) => {
      update((panes) =>
        panes.map((pane) => {
          if (pane.paneId !== paneId) return pane;
          if (pane.tabs && pane.tabs.length > 1) {
            const next = closePaneTab(paneTabs(pane), surfaceId);
            return next ? withTabs(pane, next) : pane;
          }
          return toolPaneSurface(pane)?.id === surfaceId
            ? {
                paneId,
                kind: "empty",
                environmentId: pane.environmentId,
                threadId: pane.threadId,
              }
            : pane;
        }),
      );
    },
    [update],
  );

  return useMemo(
    () => ({
      toolPanes,
      addEmpty,
      remove,
      getPanes,
      openSurface,
      updateSurface,
      clearSurface,
      attachEmpty,
      getUserActionRevision,
      recordUserAction,
      selectTab,
      stepTab,
      moveTab,
      transferTab,
      closeTab,
      takeClosedTab,
      rememberClosedChat,
      setOpensAsTabs,
      getHiddenPanes,
      hidePanes,
      restorePanes,
      subscribe,
    }),
    [
      subscribe,
      getHiddenPanes,
      hidePanes,
      restorePanes,
      transferTab,
      selectTab,
      stepTab,
      moveTab,
      closeTab,
      takeClosedTab,
      rememberClosedChat,
      setOpensAsTabs,
      toolPanes,
      addEmpty,
      remove,
      getPanes,
      openSurface,
      updateSurface,
      clearSurface,
      attachEmpty,
      getUserActionRevision,
      recordUserAction,
    ],
  );
}

export function toolPaneSurface(pane: ToolPane): RightPanelSurface | null {
  if (pane.kind === "surface") return pane.surface ?? null;
  if (pane.kind === "terminal" && pane.terminalId) return terminalSurface(pane.terminalId);
  if (pane.kind === "diff") return { id: "diff", kind: "diff" };
  return null;
}

export function canTakeTab(source: ToolPane, target: ToolPane): boolean {
  return (
    source.paneId !== target.paneId &&
    source.environmentId === target.environmentId &&
    source.threadId === target.threadId &&
    canHoldTabs(toolPaneSurface(target))
  );
}

export function toolPaneSurfaces(pane: ToolPane): readonly RightPanelSurface[] {
  if (pane.tabs && pane.tabs.length > 0) return pane.tabs;
  const surface = toolPaneSurface(pane);
  return surface ? [surface] : [];
}

function paneTabs(pane: ToolPane): PaneTabs<RightPanelSurface> {
  const tabs = toolPaneSurfaces(pane);
  return { tabs, activeId: toolPaneSurface(pane)?.id ?? tabs[0]?.id ?? "" };
}

function withTabs(pane: ToolPane, state: PaneTabs<RightPanelSurface>): ToolPane {
  const surface = state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0]!;
  const { tabs: _tabs, terminalId: _terminalId, ...rest } = pane;
  return state.tabs.length > 1
    ? { ...rest, kind: "surface", surface, tabs: state.tabs }
    : { ...rest, kind: "surface", surface };
}
