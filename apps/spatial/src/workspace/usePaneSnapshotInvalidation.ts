import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import type { createPaneLifecycleStore } from "./paneLifecycle";
import { hasLivePaneProducer, livePaneProducer } from "./panePictureSnapshot";
import { observePaneVisualChanges } from "./paneVisualChanges";
import { describeElement, pictureLog, pictureStatusRequested } from "./PictureStatusPanel";
import type { PaneSnapshotContext } from "./useSavedPanePictures";

const SCROLL_GESTURE_MS = 1000;
const COMPOSER_EDITOR = '[data-testid="composer-editor"]';

type SnapshotsValue = typeof PaneSnapshotContext extends React.Context<infer T> ? T : never;

export interface UsePaneSnapshotInvalidationOptions {
  paneId: string;
  active: boolean;
  visible: boolean;
  mounted: boolean;
  picturable: string | null;
  contentRef: RefObject<HTMLDivElement | null>;
  lifecycle: ReturnType<typeof createPaneLifecycleStore> | null;
  snapshots: SnapshotsValue;
  localStateAtRisk: RefObject<boolean>;
  changedSincePicture: RefObject<boolean>;
  onVisualRevision: (revision: number) => void;
}

export function usePaneSnapshotInvalidation({
  paneId,
  active,
  visible,
  mounted,
  picturable,
  contentRef,
  lifecycle,
  snapshots,
  localStateAtRisk,
  changedSincePicture,
  onVisualRevision,
}: UsePaneSnapshotInvalidationOptions) {
  const scrollGestureAt = useRef(-Infinity);
  const scrollPointers = useRef(new Set<number>());
  const snapshotPrepared = useRef(false);
  const producerInspected = useRef(false);
  const scrollOffsets = useRef(new WeakMap<HTMLElement, string>());

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element || !snapshots) return;
    if (!mounted) {
      snapshotPrepared.current = false;
      producerInspected.current = false;
      pictureLog.producers.delete(paneId);
      return;
    }
    const inspectProducer = () => {
      if (!snapshots) return;
      const producer = livePaneProducer(element);
      if (producer && pictureStatusRequested)
        pictureLog.producers.set(paneId, describeElement(producer));
      else pictureLog.producers.delete(paneId);
      onVisualRevision(snapshots.setLiveProducer(paneId, producer !== null));
    };
    if (!producerInspected.current) {
      inspectProducer();
      producerInspected.current = true;
    }
    const producerChanged = (record: MutationRecord) =>
      record.attributeName === "data-browser-surface-slot" ||
      [...record.addedNodes, ...record.removedNodes].some(
        (node) => node instanceof Element && hasLivePaneProducer(node),
      );
    if (picturable !== null && !snapshotPrepared.current) {
      for (const scroller of element.querySelectorAll<HTMLElement>(
        `.messages-timeline-scroll, [data-tool-group-scroll], ${COMPOSER_EDITOR}`,
      ))
        scrollOffsets.current.set(scroller, `${scroller.scrollLeft}|${scroller.scrollTop}`);
      snapshotPrepared.current = true;
    }
    const invalidate = (event?: Event) => {
      if (lifecycle && !lifecycle.isMounted(paneId)) return;
      if (event?.type === "scroll" && event.target instanceof HTMLElement) {
        const target = event.target;
        const next = `${target.scrollLeft}|${target.scrollTop}`;
        const previous = scrollOffsets.current.get(target);
        scrollOffsets.current.set(target, next);
        const restored =
          previous === undefined &&
          target.matches(".messages-timeline-scroll, [data-tool-group-scroll]");
        if (restored || next === (previous ?? "0|0")) return;
        if (
          scrollPointers.current.size > 0 ||
          performance.now() - scrollGestureAt.current < SCROLL_GESTURE_MS
        )
          changedSincePicture.current = true;
      }
      if (!snapshotPrepared.current) return;
      if (active && picturable !== null) snapshots?.invalidate(paneId, true);
      else snapshots?.invalidate(paneId);
      if (picturable === null || !snapshots) return;
      onVisualRevision(snapshots.request(paneId, element));
    };
    const contentChanged = (records: MutationRecord[]) => {
      const attributes = new Map<Element, Set<string>>();
      return records.some((record) => {
        const { target, type, attributeName, oldValue } = record;
        const node = target instanceof Element ? target : target.parentElement;
        if (!node?.closest('[data-chat-composer-surface="true"]'))
          return (
            type === "attributes" &&
            ["aria-expanded", "data-user-message-collapsed", "open"].includes(
              attributeName ?? "",
            ) &&
            oldValue !== node?.getAttribute(attributeName!)
          );
        if (type !== "attributes" || !(target instanceof Element) || attributeName === null)
          return true;
        if (attributeName === "name" || target.matches('[hidden], .hidden, input[type="hidden"]'))
          return false;
        if (
          attributeName === "aria-expanded" &&
          (oldValue ?? "false") === (target.getAttribute(attributeName) ?? "false")
        )
          return false;
        let seen = attributes.get(target);
        if (!seen) attributes.set(target, (seen = new Set()));
        if (seen.has(attributeName)) return false;
        seen.add(attributeName);
        const currentValue = target.getAttribute(attributeName);
        if (attributeName === "style" && target.matches("input, textarea, [contenteditable]")) {
          const pictureStyle = (value: string | null) =>
            (value ?? "")
              .split(";")
              .map((property) => property.trim())
              .filter((property) => property && !/^caret-color\s*:/.test(property))
              .join(";");
          return pictureStyle(oldValue) !== pictureStyle(currentValue);
        }
        if (attributeName === "class" && target.matches(COMPOSER_EDITOR)) {
          const pictureClasses = (value: string | null) =>
            (value ?? "")
              .split(/\s+/)
              .filter((name) => name !== "ProseMirror-focused")
              .join(" ")
              .trim();
          return pictureClasses(oldValue) !== pictureClasses(currentValue);
        }
        return oldValue !== currentValue;
      });
    };
    const inspectChanges = (records: MutationRecord[]) => {
      if (lifecycle && !lifecycle.isMounted(paneId)) return;
      if (
        snapshotPrepared.current &&
        records.some(
          (record) =>
            record.type === "attributes" &&
            ["aria-expanded", "data-user-message-collapsed", "open"].includes(
              record.attributeName ?? "",
            ) &&
            (record.target as Element).closest(".messages-timeline-scroll") !== null &&
            record.oldValue !== (record.target as Element).getAttribute(record.attributeName!),
        )
      )
        localStateAtRisk.current = true;
      if (records.some(producerChanged)) inspectProducer();
      if (contentChanged(records)) {
        if (snapshotPrepared.current) changedSincePicture.current = true;
        invalidate();
      }
    };
    const observer = new MutationObserver(inspectChanges);
    const stopFlushing = observePaneVisualChanges(paneId, () => {
      inspectChanges(observer.takeRecords());
    });
    observer.observe(element, {
      attributes: true,
      attributeOldValue: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    const events = ["scroll", "input", "drop", "load"] as const;
    for (const event of events)
      element.addEventListener(event, invalidate, { capture: true, passive: true });
    const gestures = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    const noteGesture = (event: Event) => {
      if (event.type === "keydown" && (event.target as Element).closest?.(COMPOSER_EDITOR)) return;
      if (event.type === "pointerdown")
        scrollPointers.current.add((event as PointerEvent).pointerId);
      scrollGestureAt.current = performance.now();
    };
    for (const event of gestures)
      element.addEventListener(event, noteGesture, { capture: true, passive: true });
    const releases = ["pointerup", "pointercancel", "lostpointercapture", "blur"] as const;
    const releasePointer = (event: Event) => {
      if (event.type === "blur") {
        if (event.target === window) scrollPointers.current.clear();
      } else if (scrollPointers.current.delete((event as PointerEvent).pointerId))
        scrollGestureAt.current = performance.now();
    };
    for (const event of releases)
      window.addEventListener(event, releasePointer, { capture: true, passive: true });
    return () => {
      for (const event of releases) window.removeEventListener(event, releasePointer, true);
      for (const event of gestures) element.removeEventListener(event, noteGesture, true);
      const pending = observer.takeRecords();
      if (element.childElementCount > 0 && (!lifecycle || lifecycle.isMounted(paneId))) {
        if (pending.some(producerChanged)) inspectProducer();
        if (snapshotPrepared.current && contentChanged(pending)) snapshots?.invalidate(paneId);
      }
      stopFlushing();
      observer.disconnect();
      for (const event of events) element.removeEventListener(event, invalidate, true);
    };
  }, [
    active,
    changedSincePicture,
    contentRef,
    lifecycle,
    localStateAtRisk,
    mounted,
    onVisualRevision,
    paneId,
    picturable,
    snapshots,
  ]);

  useEffect(() => {
    void visible;
    if (picturable !== null && contentRef.current && snapshots) {
      onVisualRevision(snapshots.request(paneId, contentRef.current));
    }
  }, [active, contentRef, onVisualRevision, paneId, picturable, snapshots, visible]);
}
