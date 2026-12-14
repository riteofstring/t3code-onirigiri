import type { ThreadGroup } from "@t3tools/contracts";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

type Groups = ReadonlyMap<string, ThreadGroup | null>;

function trackGroups(stage: HTMLElement, overlay: HTMLElement, labels: Groups, columns: boolean) {
  const world = stage.querySelector<HTMLElement>("[data-onirigiri-world-surface]");
  if (!world) return;
  const panes = new Map<HTMLElement, string | null>();
  const names = new Map(
    Array.from(overlay.children, (element) => {
      const label = element as HTMLElement;
      return [label.dataset.groupId ?? null, label] as const;
    }),
  );

  const position = () => {
    const view = stage.getBoundingClientRect();
    const narrow =
      !columns && (stage.parentElement?.getBoundingClientRect().width ?? view.width) < 600;
    if (!columns) {
      overlay.style.top = stage.offsetTop + "px";
      overlay.style.height = narrow ? "36px" : view.height + "px";
    }
    let focused: string | null | undefined;
    let firstTop = Infinity;
    const length = columns ? view.width : view.height;
    const bounds = new Map<string | null, { start: number; end: number }>();
    for (const [pane, id] of panes) {
      const rect = pane.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (pane.dataset.focused === "true") focused = id;
      firstTop = Math.min(firstTop, rect.top - view.top);
      const start = columns ? rect.left - view.left : rect.top - view.top;
      const end = start + (columns ? rect.width : rect.height);
      const band = bounds.get(id);
      if (band) {
        band.start = Math.min(band.start, start);
        band.end = Math.max(band.end, end);
      } else bounds.set(id, { start, end });
    }
    overlay.dataset.narrow = String(narrow);
    if (narrow && focused === undefined) {
      let largest = 0;
      for (const [id, band] of bounds) {
        const visible = Math.min(length, band.end) - Math.max(0, band.start);
        if (visible > largest) {
          largest = visible;
          focused = id;
        }
      }
    }
    if (columns && Number.isFinite(firstTop)) overlay.style.top = Math.max(8, firstTop - 61) + "px";
    for (const [id, label] of names) {
      const band = bounds.get(id);
      const start = Math.max(0, band?.start ?? length);
      const end = Math.min(length, band?.end ?? 0);
      const extent = end - start;
      label.hidden = narrow ? id !== focused : extent <= 0;
      if (label.hidden) continue;
      label.dataset.active = String(id === focused);
      if (columns) {
        label.style.left = (start + end) / 2 + "px";
        label.style.width = Math.max(0, extent - 8) + "px";
      } else {
        label.style.top = narrow
          ? "18px"
          : Math.max(20, Math.min(length - 20, (start + end) / 2)) + "px";
      }
    }
  };

  const motion = new MutationObserver(position);
  const observe = () => {
    motion.disconnect();
    motion.observe(world, { attributeFilter: ["style"] });
    panes.clear();
    for (const pane of world.querySelectorAll<HTMLElement>(
      ':scope > [data-onirigiri-slot="pane"]',
    )) {
      const group = labels.get(pane.dataset.onirigiriPaneId ?? "");
      if (group === undefined) continue;
      panes.set(pane, group?.id ?? null);
      motion.observe(pane, { attributeFilter: ["style", "data-focused"] });
    }
    position();
  };
  const membership = new MutationObserver(observe);
  membership.observe(world, { childList: true });
  const resize = new ResizeObserver(position);
  resize.observe(stage);
  observe();
  return () => {
    resize.disconnect();
    membership.disconnect();
    motion.disconnect();
  };
}

export function GroupLabels({
  workspace,
  labels,
  columns,
}: {
  workspace: HTMLElement;
  labels: Groups;
  columns: boolean;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const stage = workspace.querySelector<HTMLElement>('[data-onirigiri-slot="stage"]');
  useLayoutEffect(() => {
    if (stage && overlay.current) return trackGroups(stage, overlay.current, labels, columns);
  }, [stage, labels, columns]);
  if (!stage) return null;
  const groups = new Map(
    Array.from(labels.values(), (group) => [group?.id ?? null, group?.name ?? "Ungrouped"]),
  );
  return createPortal(
    <div ref={overlay} className="spatial-group-labels" data-axis={columns ? "columns" : "rows"}>
      {Array.from(groups, ([id, name]) => (
        <span
          key={id === null ? "ungrouped" : "group:" + id}
          data-group-id={id ?? undefined}
          className="spatial-group-label"
          dir="auto"
        >
          <span>{name}</span>
        </span>
      ))}
    </div>,
    columns ? stage : (stage.parentElement ?? stage),
  );
}
