import type { ScopedProjectRef, ThreadGroup, ThreadId } from "@t3tools/contracts";
import type { DraftId } from "@t3tools/web/src/composerDraftStore";
import { toastManager } from "@t3tools/web/src/components/ui/toast";
import { useCallback, useRef } from "react";
import { draftPaneId } from "./useWorkspacePanes";
import type { DockSide, PanePlacement } from "./workspaceLayout";

export type PendingDraftOp =
  | { kind: "replace"; toolPaneId: string; shouldFocus: boolean }
  | { kind: "place"; placement: PanePlacement; shouldFocus: boolean }
  | { kind: "dock"; anchorPaneId: string; side: DockSide; shouldFocus: boolean }
  | { kind: "split"; anchorPaneId: string; position: "below"; shouldFocus: boolean }
  | { kind: "focus" };

export type NewThreadCreator = (
  projectRef: ScopedProjectRef,
  options?: {
    fresh?: boolean;
    group?: ThreadGroup;
    onDraftCreated?: (draft: { draftId: DraftId; threadId: ThreadId }) => void;
  },
) => Promise<{ draftId: DraftId; threadId: ThreadId } | null>;

export function useDraftCreation(newThread: NewThreadCreator) {
  const pendingDraftOpsRef = useRef(new Map<string, PendingDraftOp>());
  const suppressedDraftRouteIdsRef = useRef(new Set<string>());

  const consumeSuppressedDraftRoute = useCallback((paneId: string) => {
    return suppressedDraftRouteIdsRef.current.delete(paneId);
  }, []);

  const createDraftPane = useCallback(
    async ({
      project,
      op,
      group,
      suppressRouteFocus = false,
      onUnconsumed,
    }: {
      project: ScopedProjectRef;
      op: PendingDraftOp;
      group?: ThreadGroup;
      suppressRouteFocus?: boolean;
      onUnconsumed?: (paneId: string) => void;
    }): Promise<{ paneId: string; alreadyConsumed: boolean } | null> => {
      let createdPaneId: string | null = null;
      let draft: { draftId: DraftId; threadId: ThreadId } | null = null;
      try {
        draft = await newThread(project, {
          fresh: true,
          ...(group ? { group } : {}),
          onDraftCreated: (created) => {
            createdPaneId = draftPaneId({ environmentId: project.environmentId, ...created });
            pendingDraftOpsRef.current.set(createdPaneId, op);
            if (suppressRouteFocus) {
              suppressedDraftRouteIdsRef.current.add(createdPaneId);
            }
          },
        });
      } catch (error) {
        if (createdPaneId) {
          pendingDraftOpsRef.current.delete(createdPaneId);
          suppressedDraftRouteIdsRef.current.delete(createdPaneId);
        }
        toastManager.add({
          type: "error",
          title: "Could not create a new chat",
          description: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
      if (!draft) {
        if (createdPaneId) {
          pendingDraftOpsRef.current.delete(createdPaneId);
          suppressedDraftRouteIdsRef.current.delete(createdPaneId);
        }
        return null;
      }
      const paneId = draftPaneId({ environmentId: project.environmentId, ...draft });
      const alreadyConsumed = !pendingDraftOpsRef.current.delete(paneId);
      if (!alreadyConsumed) {
        onUnconsumed?.(paneId);
      }
      return { paneId, alreadyConsumed };
    },
    [newThread],
  );

  return {
    pendingDraftOpsRef,
    suppressedDraftRouteIdsRef,
    consumeSuppressedDraftRoute,
    createDraftPane,
  };
}
