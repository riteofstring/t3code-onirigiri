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
import { useLayoutEffect, useRef, useState, memo } from "react";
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
const overviewNames: Partial<Record<Status, string>> = {
  input: "Needs input",
  approval: "Approval",
  done: "Done",
};

function trackMarkers(map: SVGSVGElement, layer: SVGGElement) {
  let widthPx = map.clientWidth;
  let heightPx = map.clientHeight;
  const layout = () => {
    const box = map.viewBox.baseVal;
    const scale = Math.min(widthPx / box.width, heightPx / box.height);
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
      const transform = `translate(${x} ${y}) scale(${size / 16})`;
      if (marker.getAttribute("transform") !== transform)
        marker.setAttribute("transform", transform);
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
  const resize = new ResizeObserver(([entry]) => {
    if (!entry) return;
    widthPx = entry.contentRect.width;
    heightPx = entry.contentRect.height;
    layout();
  });
  resize.observe(map);
  layout();
  return () => {
    observer.disconnect();
    resize.disconnect();
  };
}

interface StatusProps {
  minimap: boolean;
  overview: boolean;
  workspace: HTMLElement;
  panes: readonly WorkspacePaneDefinition[];
  groups: ChatTabGroups;
}

export const PaneStatuses = memo(function PaneStatuses(props: StatusProps) {
  const threads = useQuietThreadShells();
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const now = new Date(useSnoozeWakeClock(threads)).toISOString();
  return <MinimapStatusLayer {...props} threads={threads} visits={visits} now={now} />;
});

export function MinimapStatusLayer({
  workspace,
  minimap,
  overview,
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
  const enabled = minimap && statuses.size > 0;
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
  const stage = overview && workspace.querySelector<HTMLElement>('[data-onirigiri-slot="stage"]');
  return (
    <>
      {stage && statuses.size > 0 && <OverviewStatuses stage={stage} statuses={statuses} />}
      {enabled &&
        createPortal(
          <>
            {Array.from(statuses, ([id, status]) => {
              const [title] = badges[status];
              return (
                <g key={id} data-chat-pane={id} data-status={status}>
                  <title>{title}</title>
                  <StatusIcon status={status} />
                </g>
              );
            })}
          </>,
          layer,
        )}
    </>
  );
}

function StatusIcon({ status }: { status: Status }) {
  const [, fill, path] = badges[status];
  return (
    <>
      <circle r="7.5" fill={fill} stroke="white" strokeWidth="1" />
      <path
        d={path}
        fill="none"
        stroke="white"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </>
  );
}

function OverviewStatuses({
  stage,
  statuses,
}: {
  stage: HTMLElement;
  statuses: ReadonlyMap<string, Status>;
}) {
  const world = stage.querySelector<HTMLElement>("[data-onirigiri-world-surface]");
  const overlay = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = overlay.current;
    if (!world || !layer) return;
    const pairs = new Map<HTMLElement, HTMLElement>();
    const clear = () => {
      for (const pane of pairs.keys()) {
        pane.removeAttribute("data-spatial-status");
        pane.style.removeProperty("--status-gap");
      }
      pairs.clear();
    };
    const parseTransform = (transform: string) => {
      const match = /translate3d\(\s*([+-]?[\d.eE+-]+)px,\s*([+-]?[\d.eE+-]+)px/.exec(transform);
      if (!match) return null;
      const x = Number.parseFloat(match[1]!);
      const y = Number.parseFloat(match[2]!);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const scaleMatch = /scale\(\s*([+-]?[\d.eE+-]+)\s*\)/.exec(transform);
      const scale = scaleMatch ? Number.parseFloat(scaleMatch[1]!) : 1;
      return Number.isFinite(scale) && scale > 0 ? { x, y, scale } : null;
    };
    const position = () => {
      const wt = parseTransform(world.style.transform);
      let view: DOMRect | null = null;
      const frames = Array.from(pairs, ([pane, label]) => {
        const pt = wt ? parseTransform(pane.style.transform) : null;
        const pw = pt ? Number.parseFloat(pane.style.width) : Number.NaN;
        const ph = pt ? Number.parseFloat(pane.style.height) : Number.NaN;
        if (wt && pt && Number.isFinite(pw) && Number.isFinite(ph) && pw > 0 && ph > 0) {
          return {
            pane,
            label,
            left: wt.x + pt.x * wt.scale,
            top: wt.y + pt.y * wt.scale,
            width: pw * pt.scale * wt.scale,
            height: ph * pt.scale * wt.scale,
            unscaledWidth: pw,
          };
        }
        view ??= stage.getBoundingClientRect();
        const box = pane.getBoundingClientRect();
        return {
          pane,
          label,
          left: box.left - view.left,
          top: box.top - view.top,
          width: box.width,
          height: box.height,
          unscaledWidth: pane.offsetWidth,
        };
      });
      for (const { pane, label, left, top, width, height, unscaledWidth } of frames) {
        const hidden = width < 48 || height < 36;
        if (label.hidden !== hidden) label.hidden = hidden;
        if (unscaledWidth && width) {
          const gap = Math.ceil((26 * unscaledWidth) / width) + "px";
          if (pane.style.getPropertyValue("--status-gap") !== gap)
            pane.style.setProperty("--status-gap", gap);
        }
        if (hidden) continue;
        const leftPx = left + width / 2 + "px";
        const topPx = top + height / 2 + "px";
        const maxWidthPx = Math.max(24, width - 12) + "px";
        if (label.style.left !== leftPx) label.style.left = leftPx;
        if (label.style.top !== topPx) label.style.top = topPx;
        if (label.style.maxWidth !== maxWidthPx) label.style.maxWidth = maxWidthPx;
      }
    };
    const motion = new MutationObserver(position);
    const observe = () => {
      motion.disconnect();
      motion.observe(world, { attributeFilter: ["style"] });
      clear();
      const labels = new Map(
        Array.from(layer.children, (node) => {
          const label = node as HTMLElement;
          return [label.dataset.paneId, label] as const;
        }),
      );

      for (const label of labels.values()) label.hidden = true;
      for (const pane of world.querySelectorAll<HTMLElement>(
        ':scope > [data-onirigiri-slot="pane"]',
      )) {
        const label = labels.get(pane.dataset.onirigiriPaneId);
        if (!label) continue;
        pane.setAttribute("data-spatial-status", "");
        pairs.set(pane, label);
        motion.observe(pane, { attributeFilter: ["style"] });
      }
      position();
    };
    const membership = new MutationObserver(observe);
    membership.observe(world, { childList: true });
    membership.observe(layer, { childList: true });
    const resize = new ResizeObserver(position);
    resize.observe(stage);
    observe();
    return () => {
      motion.disconnect();
      membership.disconnect();
      resize.disconnect();
      clear();
    };
  }, [stage, world]);
  return createPortal(
    <div ref={overlay} className="spatial-overview-statuses">
      {Array.from(statuses, ([id, status]) => (
        <span
          key={id}
          data-pane-id={id}
          data-status={status}
          style={{ "--status-color": badges[status][1] } as React.CSSProperties}
        >
          <OverviewIcon status={status} />
          <span>{overviewNames[status] ?? badges[status][0]}</span>
        </span>
      ))}
    </div>,
    stage,
  );
}

function OverviewIcon({ status }: { status: Status }) {
  const question = <path d="M10 9a2 2 0 1 1 3 1.73Q12 11.3 12 13M12 16h.01" />;
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {status === "input" ? (
        <>
          <path d="M5 19 2 22l1.6-6A10 10 0 1 1 8 21Z" />
          {question}
        </>
      ) : status === "approval" ? (
        <>
          <path d="M12 2Q8 5 4 5v6q0 7 8 11 8-4 8-11V5q-4 0-8-3Z" />
          {question}
        </>
      ) : status === "working" || status === "preparing" || status === "waiting" ? (
        <>
          <circle cx="12" cy="12" r="10" strokeDasharray="3 3.28" />
          {status === "waiting" && <circle cx="12" cy="12" r="1.5" fill="currentColor" />}
        </>
      ) : (
        <g transform="translate(12 12) scale(1.5)">
          <StatusIcon status={status} />
        </g>
      )}
    </svg>
  );
}
