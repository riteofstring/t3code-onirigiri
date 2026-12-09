import type { RightPanelSurface } from "@t3tools/web/src/rightPanelStore";
import { useState } from "react";

import { toolSurfaceTitle } from "./useWorkspacePanes";

export function PaneTabStrip({
  tabs,
  activeId,
  onSelect,
  onClose,
  onMove,
}: {
  tabs: readonly RightPanelSurface[];
  activeId: string | undefined;
  onSelect: (surfaceId: string) => void;
  onClose: (surfaceId: string) => void;
  onMove: (surfaceId: string, index: number) => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  return (
    <div
      role="tablist"
      aria-label="Pane tabs"
      className="flex h-8 min-h-8 shrink-0 items-stretch gap-px overflow-x-auto border-b border-border bg-background px-(--workspace-gutter-start) [scrollbar-width:none]"
      data-spatial-pane-tabs
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === activeId;
        const title = toolSurfaceTitle(tab);
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            title={title}
            draggable
            data-dragging={dragged === tab.id ? "" : undefined}
            className="group/tab relative flex max-w-48 min-w-0 cursor-default items-center gap-1 rounded-t-md pr-1 pl-2.5 text-xs text-muted-foreground outline-none select-none hover:bg-accent/60 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring aria-selected:bg-accent aria-selected:text-foreground data-dragging:opacity-50"
            onPointerDown={(event) => {
              if (event.button === 0) onSelect(tab.id);
            }}
            onAuxClick={(event) => {
              if (event.button !== 1) return;
              event.preventDefault();
              onClose(tab.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(tab.id);
              }
            }}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", title);
              setDragged(tab.id);
            }}
            onDragOver={(event) => {
              if (dragged === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={(event) => {
              if (dragged === null) return;
              event.preventDefault();
              onMove(dragged, index);
              setDragged(null);
            }}
            onDragEnd={() => setDragged(null)}
          >
            <span className="min-w-0 truncate">{title}</span>
            <button
              type="button"
              tabIndex={-1}
              aria-label={`Close ${title}`}
              className="flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover/tab:opacity-100 group-aria-selected/tab:opacity-100 hover:bg-foreground/10 hover:text-foreground"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onClose(tab.id)}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                width="10"
                height="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
              >
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
