import { createPortal } from "react-dom";

import { useTabDrag } from "./tabDrag";

export function TabDragOverlay() {
  const drag = useTabDrag();
  if (!drag) return null;
  const { zone } = drag;
  return createPortal(
    <div
      className="fixed inset-0 z-[90] cursor-grabbing select-none"
      data-spatial-tab-drag-overlay
      aria-hidden="true"
    >
      {zone ? (
        <div
          className="pointer-events-none absolute flex items-center justify-center rounded-xl bg-foreground/[0.06] ring-2 ring-foreground/30 ring-inset"
          style={{
            left: zone.rect.x,
            top: zone.rect.y,
            width: zone.rect.width,
            height: zone.rect.height,
          }}
        >
          <span className="flex h-6.5 items-center rounded-md bg-foreground px-2.5 text-xs font-medium text-background shadow-md">
            {zone.label}
          </span>
        </div>
      ) : null}
      {zone?.marker ? (
        <div
          className="pointer-events-none absolute w-0.5 -translate-x-1/2 rounded-full bg-foreground"
          style={{ left: zone.marker.x, top: zone.marker.y, height: zone.marker.height }}
        />
      ) : null}
      <div
        className="pointer-events-none absolute flex h-7 max-w-64 items-center rounded-lg border border-border bg-popover px-2.5 text-[13px] text-popover-foreground shadow-lg"
        style={{
          transform: `translate(${drag.x - 24}px, ${drag.y - 14}px) rotate(-2deg)`,
          left: 0,
          top: 0,
        }}
      >
        <span className="min-w-0 truncate">{drag.source.title}</span>
      </div>
    </div>,
    document.body,
  );
}
