import type { ThreadGroup } from "@t3tools/contracts";
import { createPortal } from "react-dom";
import { usesSidebarGroups } from "./workspaceLayout";
import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

interface LabelPane {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly plane: number;
  readonly slot: number;
}

export function groupLabelAnchors(
  placed: readonly LabelPane[],
  mode: WorkspaceLayoutMode,
  view: { left: number; top: number; right: number; bottom: number },
  scale: number,
) {
  if (!usesSidebarGroups(mode)) return [];
  const columns = mode !== "group-rows";
  const lanes = new Map<number, { id: string; edge: number; start: number; end: number }>();
  for (const pane of placed) {
    const lane = columns ? pane.slot : pane.plane;
    const start = columns ? pane.left : pane.top;
    const end = start + (columns ? pane.width : pane.height);
    const edge = columns ? pane.top : pane.left;
    const bounds = lanes.get(lane);
    if (!bounds) lanes.set(lane, { id: pane.id, edge, start, end });
    else {
      bounds.start = Math.min(bounds.start, start);
      bounds.end = Math.max(bounds.end, end);
      bounds.edge = Math.min(bounds.edge, edge);
    }
  }
  return Array.from(lanes, ([lane, bounds]) => {
    const end = Math.min(columns ? view.right : view.bottom, bounds.end);
    const start = Math.max(columns ? view.left : view.top, bounds.start);
    const center = (start + end) / 2;
    return {
      id: bounds.id,
      lane,
      screenCenter: (center - (columns ? view.left : view.top)) * scale,
      scale,
      left: columns ? center : Math.max(view.left, bounds.edge),
      top: columns ? Math.max(view.top, bounds.edge) : center,
      margin: (bounds.edge - (columns ? view.top : view.left)) * scale,
      extent: (end - start) * scale,
    };
  }).filter((anchor) => anchor.extent > 24);
}

export type GroupAnchor = ReturnType<typeof groupLabelAnchors>[number];

type Groups = ReadonlyMap<string, ThreadGroup | null>;

function stripAnchors(anchors: readonly GroupAnchor[], groups: Groups) {
  const runs: GroupAnchor[] = [];
  for (const anchor of anchors.toSorted((a, b) => a.lane - b.lane)) {
    const last = runs.at(-1);
    if (!last || groups.get(last.id)?.id !== groups.get(anchor.id)?.id) {
      runs.push({ ...anchor });
      continue;
    }
    const start = last.screenCenter - last.extent / 2;
    const end = anchor.screenCenter + anchor.extent / 2;
    const center = (start + end) / 2;
    last.left += (center - last.screenCenter) / last.scale;
    last.screenCenter = center;
    last.extent = end - start;
  }
  return runs;
}

export function GroupLabels({
  container,
  anchors,
  labels,
  mode,
  overview,
}: {
  container: HTMLElement | null;
  anchors: readonly GroupAnchor[];
  labels: Groups | null;
  mode: WorkspaceLayoutMode;
  overview: boolean;
}) {
  const world = container?.parentElement;
  if (!world || !labels) return null;
  const columns = mode !== "group-rows";
  const visible = mode === "group-strip" ? stripAnchors(anchors, labels) : anchors;
  return visible.map(({ id, lane, scale, left, top, margin, extent, screenCenter }) => {
    if (!labels.has(id)) return null;
    const name = labels.get(id)?.name ?? "Ungrouped";
    if (!overview && margin < (columns ? 32 : 110)) {
      return (
        <span
          key={lane}
          className="spatial-group-label spatial-group-gutter"
          data-vertical={!columns}
          style={{
            left: columns ? screenCenter : 15,
            top: columns ? 15 : screenCenter,
            maxInlineSize: Math.min(200, extent - 10),
          }}
          dir="auto"
        >
          {name}
        </span>
      );
    }
    const outside = margin >= (columns ? 32 : 110);
    const offset = outside ? "calc(-100% - 6px)" : "5px";
    const translate = columns ? `translate(-50%, ${offset})` : `translate(${offset}, -50%)`;
    return createPortal(
      <span
        className="spatial-group-label"
        style={{
          left,
          top,
          maxInlineSize: Math.min(200, columns ? extent - 10 : outside ? margin - 12 : 150),
          transform: `scale(${1 / scale}) ${translate}`,
        }}
        dir="auto"
      >
        {name}
      </span>,
      world,
      lane,
    );
  });
}
