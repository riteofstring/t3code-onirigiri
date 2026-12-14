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
      scale,
      left: columns ? center : Math.max(view.left, bounds.edge),
      top: columns ? Math.max(view.top, bounds.edge) : center,
      margin: (bounds.edge - (columns ? view.top : view.left)) * scale,
      extent: (end - start) * scale,
    };
  }).filter((anchor) => anchor.extent > 24);
}

export type GroupAnchor = ReturnType<typeof groupLabelAnchors>[number];

export function GroupLabels({
  container,
  anchors,
  labels,
  columns,
  overview,
}: {
  container: HTMLElement | null;
  anchors: readonly GroupAnchor[];
  labels: ReadonlyMap<string, string> | null;
  columns: boolean;
  overview: boolean;
}) {
  const world = container?.parentElement;
  const minimumMargin = columns ? 32 : 110;
  const rotateWhenInset = !columns && !overview;
  if (!world || !labels) return null;
  return createPortal(
    anchors.map(({ id, lane, scale, left, top, margin, extent }) => {
      const name = labels.get(id);
      if (!name) return null;
      const outside = margin >= minimumMargin;
      const vertical = rotateWhenInset && !outside;
      const offset = outside ? "calc(-100% - 6px)" : "5px";
      const room = outside ? margin - 12 : 150;
      const translate = columns ? `translate(-50%, ${offset})` : `translate(${offset}, -50%)`;
      return (
        <span
          key={lane}
          className="spatial-group-label"
          data-vertical={vertical}
          style={{
            left,
            top,
            maxInlineSize: Math.min(200, columns || vertical ? extent - 10 : room),
            transform: `scale(${1 / scale}) ${translate}`,
          }}
          dir="auto"
        >
          {name}
        </span>
      );
    }),
    world,
  );
}
