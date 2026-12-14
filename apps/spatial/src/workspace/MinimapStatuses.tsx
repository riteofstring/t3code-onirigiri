import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import {
  resolveThreadLastVisitedAt,
  useSnoozeWakeClock,
} from "@t3tools/web/src/components/Sidebar.logic";
import { useQuietThreadShells } from "@t3tools/web/src/state/entities";
import { useUiStateStore } from "@t3tools/web/src/uiStateStore";
import { useLayoutEffect, useState, memo } from "react";
import { createPortal } from "react-dom";
import type { ChatTabGroups } from "./chatTabs";
import { threadPaneId, type WorkspacePaneDefinition } from "./useWorkspacePanes";

const alert = "M0 -4V1 M0 4h.01";
const working = "M4 0A4 4 0 1 1 0 -4";
const connection = "M-4 -4L4 4 M-5 0L-3 2 -1 0 M1 0L3 -2 5 0";
const badges = {
  failed: ["Failed", "#dc2626", alert],
  limited: ["Usage limited", "#b45309", alert],
  approval: ["Approval needed", "#b45309", "M0 -5L5 -3Q5 3 0 5Q-5 3 -5 -3Z"],
  input: ["Awaiting input", "#4f46e5", "M-3 -2C-3 -6 3 -6 3 -2Q3 0 0 1V2 M0 5h.01"],
  request: ["Guest request", "#9333ea", "M-2 -2a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M-4 4Q0 -1 4 4"],
  offline: ["Offline", "#52525b", connection],
  reconnecting: ["Reconnecting", "#52525b", connection],
  connecting: ["Connecting", "#52525b", connection],
  woke: ["Woke from snooze", "#b45309", "M-4 2H4L3 0V-1A3 3 0 0 0 -3 -1V0Z M0 5h.01"],
  done: ["Completed", "#15803d", "M-4 0L-1 3 4 -3"],
  working: ["Working", "#0369a1", working],
  preparing: ["Setting up", "#0369a1", working],
  waiting: ["Waiting", "#52525b", "M-2 -3V3 M2 -3V3"],
} as const;

type Status = keyof typeof badges;
const priority = Object.keys(badges);

function trackMarkers(map: SVGSVGElement, layer: SVGGElement) {
  const layout = () => {
    const box = map.viewBox.baseVal;
    const scale = Math.min(map.clientWidth / box.width, map.clientHeight / box.height);
    const panes = new Map(
      Array.from(
        map.querySelectorAll<SVGRectElement>("[data-onirigiri-minimap-pane-id]"),
        (rect) => [rect.dataset.onirigiriMinimapPaneId, rect],
      ),
    );
    for (const marker of layer.querySelectorAll<SVGGElement>("[data-chat-pane]")) {
      const pane = panes.get(marker.dataset.chatPane);
      if (!pane || !scale || !Number.isFinite(scale)) {
        marker.setAttribute("display", "none");
        continue;
      }
      marker.removeAttribute("display");
      const width = pane.width.baseVal.value;
      const height = pane.height.baseVal.value;
      const size = Math.min(16 / scale, width * 0.9, height * 0.9);
      const x = pane.x.baseVal.value + width / 2;
      const y = pane.y.baseVal.value + height / 2;
      marker.setAttribute("transform", `translate(${x} ${y}) scale(${size / 16})`);
    }
  };
  const observer = new MutationObserver(layout);
  observer.observe(map, { attributeFilter: ["viewBox"] });
  observer.observe(layer, { childList: true });
  const cells = map.querySelector("[data-onirigiri-minimap-pane-id]")?.parentElement;
  if (cells)
    observer.observe(cells, {
      childList: true,
      subtree: true,
      attributeFilter: ["x", "y", "width", "height"],
    });
  const resize = new ResizeObserver(layout);
  resize.observe(map);
  layout();
  return () => {
    observer.disconnect();
    resize.disconnect();
  };
}

interface StatusProps {
  workspace: HTMLElement;
  panes: readonly WorkspacePaneDefinition[];
  groups: ChatTabGroups;
}

export const MinimapStatuses = memo(function MinimapStatuses(props: StatusProps) {
  const threads = useQuietThreadShells();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const now = new Date(useSnoozeWakeClock(threads)).toISOString();
  return <MinimapStatusLayer {...props} threads={threads} visits={visits} now={now} />;
});

export function MinimapStatusLayer({
  workspace,
  panes,
  groups,
  threads,
  visits,
  now,
}: StatusProps & {
  threads: readonly EnvironmentThreadShell[];
  visits: Readonly<Record<string, string>>;
  now: string;
}) {
  const [layer] = useState(() => document.createElementNS("http://www.w3.org/2000/svg", "g"));
  const statuses = new Map<string, Status>();
  const owners = new Map(
    groups.flatMap((group) => group.tabs.map((tab) => [tab.id, group.activeId] as const)),
  );
  const visible = new Set(panes.map((pane) => pane.paneId));
  for (const thread of threads) {
    const id = threadPaneId(thread.environmentId, thread.id);
    const owner = owners.get(id) ?? id;
    if (!visible.has(owner) || thread.archivedAt != null) continue;
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visits[key]);
    const row = { ...thread, lastVisitedAt };
    const status = resolveThreadListRowStatus(row);
    const woke = threadWokeAt(thread, { now });
    const badge =
      status !== "ready"
        ? status
        : woke &&
            thread.settledOverride !== "settled" &&
            (!lastVisitedAt || Date.parse(woke) > Date.parse(lastVisitedAt))
          ? "woke"
          : hasUnseenCompletion(row)
            ? "done"
            : null;
    const current = statuses.get(owner);
    if (badge && (!current || priority.indexOf(badge) < priority.indexOf(current)))
      statuses.set(owner, badge);
  }
  const enabled = statuses.size > 0;
  useLayoutEffect(() => {
    const map = workspace.querySelector<SVGSVGElement>('[data-onirigiri-slot="minimap"] svg');
    if (!enabled || !map) return;
    layer.setAttribute("pointer-events", "none");
    map.append(layer);
    const stop = trackMarkers(map, layer);
    return () => {
      stop();
      layer.remove();
    };
  }, [workspace, layer, enabled]);
  return createPortal(
    <>
      {Array.from(statuses, ([id, status]) => {
        const [title, fill, path] = badges[status];
        return (
          <g key={id} data-chat-pane={id} data-status={status}>
            <title>{title}</title>
            <circle r="7.5" fill={fill} stroke="white" strokeWidth="1" />
            <path
              d={path}
              fill="none"
              stroke="white"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </g>
        );
      })}
    </>,
    layer,
  );
}
