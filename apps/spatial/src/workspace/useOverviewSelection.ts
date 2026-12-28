import type { OnirigiriWorkspaceHandle } from "@riteofstring/onirigiri";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import type { WorkspacePaneDefinition } from "./useWorkspacePanes";

function isEditableOrModalTarget(target: EventTarget | null): boolean {
  const element =
    target instanceof HTMLElement
      ? target
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  if (!element) return false;
  return Boolean(
    element.isContentEditable ||
    element.closest(
      'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"], [aria-modal="true"]',
    ),
  );
}

export function useOverviewSelection({
  active,
  overview,
  panes,
  workspaceRef,
  onCloseSelected,
}: {
  active: boolean;
  overview: boolean;
  panes: readonly WorkspacePaneDefinition[] | null;
  workspaceRef: RefObject<OnirigiriWorkspaceHandle | null>;
  onCloseSelected: (paneIds: ReadonlySet<string>, ripple: boolean) => Promise<void>;
}) {
  const [selectedOverviewPaneIds, setSelectedOverviewPaneIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const visibleOverviewSelection = useMemo(() => {
    if (!overview || !panes || selectedOverviewPaneIds.size === 0) return new Set<string>();
    const liveIds = new Set(panes.map((pane) => pane.paneId));
    return new Set([...selectedOverviewPaneIds].filter((id) => liveIds.has(id)));
  }, [overview, panes, selectedOverviewPaneIds]);

  const clearSelection = useCallback(() => {
    setSelectedOverviewPaneIds(new Set());
  }, []);

  const closeSelectedOverviewPanes = useCallback(
    async (ripple: boolean) => {
      if (visibleOverviewSelection.size === 0) return;
      const targets = new Set(visibleOverviewSelection);
      setSelectedOverviewPaneIds(new Set());
      await onCloseSelected(targets, ripple);
    },
    [onCloseSelected, visibleOverviewSelection],
  );

  useEffect(() => {
    if (!active || !overview || visibleOverviewSelection.size === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableOrModalTarget(event.target)) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedOverviewPaneIds(new Set());
      } else if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        event.stopPropagation();
        void closeSelectedOverviewPanes(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, closeSelectedOverviewPanes, overview, visibleOverviewSelection.size]);

  const handleStagePointerDownCapture = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!overview || event.button !== 0 || (!event.metaKey && !event.ctrlKey)) return;
      const paneEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-onirigiri-pane-id]",
      );
      const paneId = paneEl?.dataset.onirigiriPaneId;
      if (!paneId) return;
      event.preventDefault();
      event.stopPropagation();
      setSelectedOverviewPaneIds((current) => {
        const next = new Set(current);
        if (next.has(paneId)) next.delete(paneId);
        else next.add(paneId);
        return next;
      });
    },
    [overview],
  );

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace?.getPaneElement || !panes) return;
    for (const pane of panes) {
      const el = workspace.getPaneElement(pane.paneId);
      if (!el) continue;
      if (visibleOverviewSelection.has(pane.paneId)) {
        el.setAttribute("data-spatial-overview-selected", "true");
      } else {
        el.removeAttribute("data-spatial-overview-selected");
      }
    }
  }, [panes, visibleOverviewSelection, workspaceRef]);

  return {
    visibleOverviewSelection,
    clearSelection,
    closeSelectedOverviewPanes,
    handleStagePointerDownCapture,
  };
}
