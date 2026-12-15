import type { ThreadGroup } from "@t3tools/contracts";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

type Groups = ReadonlyMap<string, ThreadGroup | null>;

function parseTransform(transform: string): { x: number; y: number; scale: number } | null {
  if (!transform) return null;
  const translate = /translate3d\(\s*([+-]?[\d.eE+-]+)px,\s*([+-]?[\d.eE+-]+)px/.exec(transform);
  if (!translate) return null;
  const x = Number.parseFloat(translate[1]!);
  const y = Number.parseFloat(translate[2]!);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const scaleMatch = /scale\(\s*([+-]?[\d.eE+-]+)\s*\)/.exec(transform);
  const scale = scaleMatch ? Number.parseFloat(scaleMatch[1]!) : 1;
  return Number.isFinite(scale) && scale > 0 ? { x, y, scale } : null;
}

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

  let stageRect = { left: 0, top: 0, width: 0, height: 0 };
  let parentWidth = 0;
  let stageOffsetTop = 0;
  const measureStage = () => {
    const view = stage.getBoundingClientRect();
    stageRect = { left: view.left, top: view.top, width: view.width, height: view.height };
    parentWidth = stage.parentElement?.getBoundingClientRect().width ?? view.width;
    stageOffsetTop = stage.offsetTop;
  };
  measureStage();

  const position = () => {
    const worldTransform = stage.clientWidth > 0 ? parseTransform(world.style.transform) : null;
    const view = worldTransform && stageRect.width > 0 ? stageRect : stage.getBoundingClientRect();
    const narrow =
      !columns &&
      (worldTransform && parentWidth > 0
        ? parentWidth
        : (stage.parentElement?.getBoundingClientRect().width ?? view.width)) < 600;
    if (!columns) {
      const topPx = (worldTransform && stageRect.width > 0 ? stageOffsetTop : stage.offsetTop) + "px";
      const heightPx = narrow ? "50px" : view.height + "px";
      if (overlay.style.top !== topPx) overlay.style.top = topPx;
      if (overlay.style.height !== heightPx) overlay.style.height = heightPx;
    }
    let focused: string | null | undefined;
    let firstTop = Infinity;
    const length = columns ? view.width : view.height;
    const bounds = new Map<string | null, { start: number; end: number }>();
    for (const [pane, id] of panes) {
      let left: number;
      let top: number;
      let width: number;
      let height: number;
      const pt = worldTransform ? parseTransform(pane.style.transform) : null;
      const pw = pt ? Number.parseFloat(pane.style.width) : Number.NaN;
      const ph = pt ? Number.parseFloat(pane.style.height) : Number.NaN;
      if (worldTransform && pt && Number.isFinite(pw) && Number.isFinite(ph) && pw > 0 && ph > 0) {
        left = worldTransform.x + pt.x * worldTransform.scale;
        top = worldTransform.y + pt.y * worldTransform.scale;
        width = pw * pt.scale * worldTransform.scale;
        height = ph * pt.scale * worldTransform.scale;
      } else {
        const rect = pane.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        left = rect.left - view.left;
        top = rect.top - view.top;
        width = rect.width;
        height = rect.height;
      }
      if (!width || !height) continue;
      if (pane.dataset.focused === "true") focused = id;
      firstTop = Math.min(firstTop, top);
      const start = columns ? left : top;
      const end = start + (columns ? width : height);
      const band = bounds.get(id);
      if (band) {
        band.start = Math.min(band.start, start);
        band.end = Math.max(band.end, end);
      } else bounds.set(id, { start, end });
    }
    const narrowValue = String(narrow);
    if (overlay.dataset.narrow !== narrowValue) overlay.dataset.narrow = narrowValue;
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
    if (columns && Number.isFinite(firstTop)) {
      const colTop = Math.max(8, firstTop - 61) + "px";
      if (overlay.style.top !== colTop) overlay.style.top = colTop;
    }
    for (const [id, label] of names) {
      const band = bounds.get(id);
      const start = Math.max(0, band?.start ?? length);
      const end = Math.min(length, band?.end ?? 0);
      const extent = end - start;
      const hidden = narrow ? id !== focused : extent <= 0;
      if (label.hidden !== hidden) label.hidden = hidden;
      if (hidden) continue;
      const activeValue = String(id === focused);
      if (label.dataset.active !== activeValue) label.dataset.active = activeValue;
      if (columns) {
        const leftPx = (start + end) / 2 + "px";
        const widthPx = Math.max(0, extent - 8) + "px";
        if (label.style.left !== leftPx) label.style.left = leftPx;
        if (label.style.width !== widthPx) label.style.width = widthPx;
      } else {
        const topPx =
          (narrow ? "25" : String(Math.max(20, Math.min(length - 20, (start + end) / 2)))) + "px";
        if (label.style.top !== topPx) label.style.top = topPx;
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
  const resize = new ResizeObserver(() => {
    measureStage();
    position();
  });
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
