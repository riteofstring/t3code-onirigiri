import type { OnirigiriOverlayHosts } from "@riteofstring/onirigiri";
import type { ProjectIconColor, ThreadGroup } from "@t3tools/contracts";
import { groupIconColor } from "@t3tools/web/src/projectIconColors";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { paneBoxInStage, parseTransform2D } from "./worldPaneGeometry";

type Groups = ReadonlyMap<string, ThreadGroup | null>;

function trackGroups(
  stage: HTMLElement,
  world: HTMLElement | null,
  overlay: HTMLElement | null,
  bands: HTMLElement | null,
  getLabels: () => Groups,
  columns: boolean,
  getShowColors: () => boolean,
) {
  if (!world) return;
  const panes = new Map<HTMLElement, string | null>();
  let names = new Map<string | null, HTMLElement>();
  let bandElements = new Map<string | null, HTMLElement>();
  const syncChildren = () => {
    names = new Map(
      overlay
        ? Array.from(overlay.children, (element) => {
            const label = element as HTMLElement;
            return [label.dataset.groupId ?? null, label] as const;
          })
        : [],
    );
    bandElements = new Map(
      bands
        ? Array.from(bands.children, (element) => {
            const band = element as HTMLElement;
            return [band.dataset.groupId ?? null, band] as const;
          })
        : [],
    );
  };
  syncChildren();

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
    const worldTransform = stageRect.width > 0 ? parseTransform2D(world.style.transform) : null;
    const view = worldTransform ? stageRect : stage.getBoundingClientRect();
    const narrow =
      !columns &&
      (worldTransform && parentWidth > 0
        ? parentWidth
        : (stage.parentElement?.getBoundingClientRect().width ?? view.width)) < 600;
    if (overlay) {
      const topPx = (worldTransform ? stageOffsetTop : stage.offsetTop) + "px";
      if (overlay.style.top !== topPx) overlay.style.top = topPx;
      if (!columns) {
        const heightPx = narrow ? "50px" : view.height + "px";
        if (overlay.style.height !== heightPx) overlay.style.height = heightPx;
      }
    }
    let focused: string | null | undefined;
    const length = columns ? view.width : view.height;
    const bounds = new Map<string | null, { start: number; end: number }>();
    for (const [pane, id] of panes) {
      const box = paneBoxInStage(pane, worldTransform, () => view);
      if (!box) continue;
      if (pane.dataset.focused === "true") focused = id;
      const start = columns ? box.left : box.top;
      const end = start + (columns ? box.width : box.height);
      const band = bounds.get(id);
      if (band) {
        band.start = Math.min(band.start, start);
        band.end = Math.max(band.end, end);
      } else bounds.set(id, { start, end });
    }
    const narrowValue = String(narrow);
    if (overlay && overlay.dataset.narrow !== narrowValue) {
      overlay.dataset.narrow = narrowValue;
    }
    if (bands && bands.dataset.narrow !== narrowValue) {
      bands.dataset.narrow = narrowValue;
    }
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
    for (const [id, bandEl] of bandElements) {
      const band = bounds.get(id);
      const start = Math.max(0, band?.start ?? length);
      const end = Math.min(length, band?.end ?? 0);
      const extent = end - start;
      const hidden = extent <= 0;
      if (bandEl.hidden !== hidden) bandEl.hidden = hidden;
      if (hidden) continue;
      const activeValue = String(id === focused);
      if (bandEl.dataset.active !== activeValue) bandEl.dataset.active = activeValue;
      if (columns) {
        const leftPx = start + "px";
        const widthPx = extent + "px";
        if (bandEl.style.left !== leftPx) bandEl.style.left = leftPx;
        if (bandEl.style.width !== widthPx) bandEl.style.width = widthPx;
      } else {
        const topPx = start + "px";
        const heightPx = extent + "px";
        if (bandEl.style.top !== topPx) bandEl.style.top = topPx;
        if (bandEl.style.height !== heightPx) bandEl.style.height = heightPx;
      }
    }
  };

  const motion = new MutationObserver(position);
  const observe = () => {
    syncChildren();
    const labels = getLabels();
    const showColors = getShowColors();
    motion.disconnect();
    motion.observe(world, { attributeFilter: ["style"] });
    const seen = new Set<HTMLElement>();
    for (const pane of world.querySelectorAll<HTMLElement>(
      ':scope > [data-onirigiri-slot="pane"]',
    )) {
      const group = labels.get(pane.dataset.onirigiriPaneId ?? "");
      if (group === undefined) continue;
      seen.add(pane);
      panes.set(pane, group?.id ?? null);
      const color = showColors ? groupIconColor(group?.icon) : undefined;
      if (color) {
        if (pane.dataset.groupColor !== color) pane.dataset.groupColor = color;
      } else if (pane.dataset.groupColor !== undefined) {
        delete pane.dataset.groupColor;
      }
      motion.observe(pane, { attributeFilter: ["style", "data-focused", "data-visible"] });
    }
    for (const pane of [...panes.keys()]) {
      if (!seen.has(pane)) {
        delete pane.dataset.groupColor;
        panes.delete(pane);
      }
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
  return {
    refresh: observe,
    dispose: () => {
      resize.disconnect();
      membership.disconnect();
      motion.disconnect();
      for (const pane of panes.keys()) delete pane.dataset.groupColor;
    },
  };
}

export function GroupLabels({
  workspace,
  getOverlayHosts,
  labels,
  columns,
  overview = true,
  showColors = true,
}: {
  workspace: HTMLElement;
  getOverlayHosts?: () => OnirigiriOverlayHosts;
  labels: Groups;
  columns: boolean;
  overview?: boolean;
  showColors?: boolean;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const bands = useRef<HTMLDivElement>(null);
  const [hosts, setHosts] = useState<{
    stage: HTMLElement | null;
    worldSurface: HTMLElement | null;
  }>({ stage: null, worldSurface: null });
  const groups = new Map<string | null, { name: string; color: ProjectIconColor | undefined }>();
  for (const group of labels.values()) {
    const id = group?.id ?? null;
    if (!groups.has(id)) {
      groups.set(id, {
        name: group?.name ?? "Ungrouped",
        color: showColors ? groupIconColor(group?.icon) : undefined,
      });
    }
  }
  const coloredGroups = Array.from(groups).filter(
    (entry): entry is [string | null, { name: string; color: ProjectIconColor }] =>
      entry[1].color !== undefined,
  );
  const active = overview || coloredGroups.length > 0;
  const readLabels = useEffectEvent(() => labels);
  const readShowColors = useEffectEvent(() => showColors);
  const readOverlayHosts = useEffectEvent(() => {
    const resolved = getOverlayHosts?.();
    const nextStage =
      resolved?.stage ?? workspace.querySelector<HTMLElement>('[data-onirigiri-slot="stage"]');
    const nextWorld =
      resolved?.worldSurface ??
      nextStage?.querySelector<HTMLElement>("[data-onirigiri-world-surface]") ??
      null;
    return { stage: nextStage, worldSurface: nextWorld };
  });
  const trackerRef = useRef<ReturnType<typeof trackGroups> | null>(null);
  const colorSignature = coloredGroups.map(([id, { color }]) => `${id ?? ""}:${color}`).join("|");
  useLayoutEffect(() => {
    setHosts(readOverlayHosts());
  }, [workspace, active]);
  const { stage, worldSurface } = hosts;
  useLayoutEffect(() => {
    if (!stage || !active) return;
    if (!overlay.current && !bands.current) return;
    const tracker = trackGroups(
      stage,
      worldSurface,
      overlay.current,
      bands.current,
      readLabels,
      columns,
      readShowColors,
    );
    trackerRef.current = tracker ?? null;
    return () => {
      trackerRef.current = null;
      tracker?.dispose();
    };
  }, [stage, worldSurface, columns, overview, active, showColors, colorSignature]);
  useLayoutEffect(() => {
    trackerRef.current?.refresh();
  }, [labels]);
  if (!stage || !active) return null;
  const axis = columns ? "columns" : "rows";
  return (
    <>
      {coloredGroups.length > 0
        ? createPortal(
            <div
              ref={bands}
              className="spatial-group-bands"
              data-axis={axis}
              data-overview={String(overview)}
              aria-hidden="true"
            >
              {coloredGroups.map(([id, { color }]) => (
                <div
                  key={id === null ? "ungrouped" : "group:" + id}
                  data-group-id={id ?? undefined}
                  data-group-color={color}
                  className="spatial-group-band"
                />
              ))}
            </div>,
            stage,
          )
        : null}
      {overview
        ? createPortal(
            <div ref={overlay} className="spatial-group-labels" data-axis={axis}>
              {Array.from(groups, ([id, { name, color }]) => (
                <span
                  key={id === null ? "ungrouped" : "group:" + id}
                  data-group-id={id ?? undefined}
                  data-group-color={color}
                  className="spatial-group-label"
                  dir="auto"
                >
                  <span>{name}</span>
                </span>
              ))}
            </div>,
            columns ? stage : (stage.parentElement ?? stage),
          )
        : null}
    </>
  );
}
