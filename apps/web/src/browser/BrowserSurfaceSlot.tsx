import { T } from "gt-react";
import { type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "../components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { useOwnerWindow } from "../lib/ownerWindow";
import { useReturnToMainWindow } from "../threadPopoutActions";

import {
  acquireBrowserSurface,
  type BrowserSurfaceRect,
  browserSurfaceElementId,
  useBrowserSurfaceStore,
} from "./browserSurfaceStore";
import { observeResize } from "../lib/observeResize";
import {
  BrowserSurfaceProjectionContext,
  browserSurfaceAncestors,
  measureBrowserSurfaceProjection,
} from "./browserSurfaceProjection";

interface BrowserSurfaceSlotProps {
  readonly tabId: string;
  readonly visible: boolean;
  readonly cornerRadius?: number;
  readonly zIndex?: number;
  readonly layoutVersion?: string | number;
  readonly className?: string;
  readonly fitSourceContent?: boolean;
  /** Page overlays (find bar, agent cursor) that must paint above the webview. */
  readonly children?: ReactNode;
}

/**
 * Where a desktop-hosted browser page shows. The page is a webview in the main window, and
 * Electron destroys a webview that moves to another document, so a thread pop-out offers the
 * way back to it instead. Only that explicit action moves the thread.
 */
export function BrowserSurfaceSlot(props: BrowserSurfaceSlotProps) {
  return useOwnerWindow() === window ? (
    <MainWindowBrowserSurfaceSlot {...props} />
  ) : (
    <BrowserInMainWindow className={props.className} />
  );
}

function BrowserInMainWindow({ className }: { readonly className?: string | undefined }) {
  const returnToMainWindow = useReturnToMainWindow();
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyTitle>
          <T>This browser tab is in the main window</T>
        </EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" variant="outline" onClick={() => returnToMainWindow?.()}>
          <T>Return to main window to view browser</T>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function MainWindowBrowserSurfaceSlot(props: BrowserSurfaceSlotProps) {
  const {
    tabId,
    visible,
    cornerRadius = 0,
    zIndex = 30,
    layoutVersion,
    className,
    fitSourceContent = false,
    children,
  } = props;
  const presentationRef = useRef({ visible, cornerRadius, zIndex });
  const updateRef = useRef<(() => void) | null>(null);
  const projectionPolicy = useContext(BrowserSurfaceProjectionContext);
  const [lifted, setLifted] = useState<{ zIndex: number; container: Element } | null>(null);
  const liftedRect = useBrowserSurfaceStore((state) =>
    lifted === null ? null : (state.byTabId[tabId]?.rect ?? null),
  );

  // The lease lives as long as this element for one tab, so the ref callback owns it.
  const attachSurface = (element: HTMLDivElement) => {
    let lease = acquireBrowserSurface(tabId, fitSourceContent);
    // The webview lives in a fixed layer outside the slot, so a sheet's stacking context would cover
    // it. Lift it above the sheet, and its overlays with it, since they cannot leave the sheet's context.
    const sheet = element.closest('[data-slot="sheet-viewport"]');
    const minZIndex = sheet ? Number(getComputedStyle(sheet).zIndex) + 1 || 0 : 0;
    if (sheet?.parentElement && minZIndex > 0) {
      setLifted({ zIndex: minZIndex, container: sheet.parentElement });
    }
    let disposed = false;
    let mutationQueued = false;
    let projectionNodes: readonly HTMLElement[] = [];
    let lastBounds: BrowserSurfaceRect | null = null;
    let lastProjection: ReturnType<typeof measureBrowserSurfaceProjection>["projection"] | null =
      null;
    const onFocus = () => projectionPolicy?.focus(element);
    const keyboard = projectionPolicy?.keyboard
      ? {
          shortcuts: projectionPolicy.keyboard.shortcuts,
          keyDown: (event: KeyboardEvent) => projectionPolicy.keyboard?.keyDown(element, event),
        }
      : undefined;
    let stopObserving = () => {};
    // Camera transforms do not resize the slot. Observe presented ancestor
    // writes, including moves that do not affect the focused pane.
    const transforms = projectionPolicy
      ? new MutationObserver(() => {
          if (disposed || mutationQueued) return;
          mutationQueued = true;
          // Let pending React commits apply pane visibility before reading layout.
          queueMicrotask(() => {
            mutationQueued = false;
            if (disposed) return;
            transforms?.takeRecords();
            update("mutation");
          });
        })
      : null;
    const update = (source: "geometry" | "mutation" | "presentation" = "geometry") => {
      const presentation = presentationRef.current;
      const zIndex = Math.max(presentation.zIndex, minZIndex);
      const ancestors = projectionPolicy ? browserSurfaceAncestors(element) : [];
      const nextObserved = projectionPolicy
        ? [...ancestors, ...projectionPolicy.occluders(element)]
        : projectionNodes;
      if (
        nextObserved.length !== projectionNodes.length ||
        nextObserved.some((node, i) => node !== projectionNodes[i])
      ) {
        stopObserving();
        transforms?.disconnect();
        for (const node of nextObserved) {
          transforms?.observe(node, { attributes: true, childList: true });
        }
        projectionNodes = nextObserved;
        stopObserving = observeResize(projectionNodes, () => update());
      }
      if (
        source === "mutation" &&
        lastBounds !== null &&
        projectionPolicy?.canPresent(element) === false
      ) {
        lease.present(lastBounds, false, presentation.cornerRadius, zIndex, lastProjection);
        return;
      }
      const rect = element.getBoundingClientRect();
      const projected = projectionPolicy
        ? measureBrowserSurfaceProjection(
            element,
            rect,
            ancestors,
            projectionPolicy,
            onFocus,
            keyboard,
          )
        : null;
      if (
        projected &&
        (projected.visible ||
          (lastProjection === null && element.clientWidth > 0 && element.clientHeight > 0))
      ) {
        lastProjection = projected.projection;
      }
      const projection = projected?.visible ? projected.projection : lastProjection;
      const bounds = projected
        ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        : {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.max(1, Math.round(rect.width)),
            height: Math.max(1, Math.round(rect.height)),
          };
      const showing =
        presentation.visible && (projected?.visible ?? (rect.width > 0 && rect.height > 0));
      lastBounds = bounds;
      const presented = lease.present(
        bounds,
        showing,
        presentation.cornerRadius,
        zIndex,
        projection,
      );
      if (source === "presentation" && presentation.visible && !presented) {
        lease.release();
        lease = acquireBrowserSurface(tabId, fitSourceContent);
        lease.present(bounds, showing, presentation.cornerRadius, zIndex, projection);
      }
    };
    const present = () => update("presentation");
    updateRef.current = present;
    update();
    const measure = () => update();
    const observed: Element[] = [element];
    // Inline shells animate without resizing the slot, so observe the shell too.
    const panel = element.closest('[data-preview-panel-mode="inline"]');
    if (panel) observed.push(panel);
    // Sidebar width changes move the slot without changing its size or column offset.
    observed.push(...document.querySelectorAll('[data-slot="sidebar-gap"]'));
    if (!projectionPolicy) stopObserving = observeResize(observed, measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    // A sheet slides in with a transform, which moves the slot without resizing anything.
    sheet?.addEventListener("transitionend", measure);
    return () => {
      disposed = true;
      stopObserving();
      transforms?.disconnect();
      sheet?.removeEventListener("transitionend", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      if (updateRef.current === present) updateRef.current = null;
      lease.release();
    };
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes visibility, radius and stacking to the desktop browser surface after layout
  useLayoutEffect(() => {
    presentationRef.current = { visible, cornerRadius, zIndex };
    updateRef.current?.();
  }, [
    cornerRadius,
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A layoutVersion bump means the slot moved without resizing, so it re-presents at the new position.
    layoutVersion,
    visible,
    zIndex,
  ]);

  return (
    <>
      <div
        ref={attachSurface}
        className={className}
        data-browser-surface-slot={tabId}
        // A modal sheet aria-hides the webview's fixed layer, so the slot adopts it in the
        // accessibility tree; the webview cannot move into the sheet without losing its guest.
        aria-owns={lifted !== null && visible ? browserSurfaceElementId(tabId) : undefined}
      />
      {lifted === null
        ? children
        : liftedRect && visible
          ? createPortal(
              // In the sheet's portal and marked as a nested portal, so the dialog keeps treating
              // it as its own content for focus, outside presses and aria-hidden.
              <div
                className="pointer-events-none fixed overflow-hidden"
                style={{
                  left: liftedRect.x,
                  top: liftedRect.y,
                  width: liftedRect.width,
                  height: liftedRect.height,
                  zIndex: Math.max(zIndex, lifted.zIndex) + 1,
                }}
                data-browser-surface-overlay={tabId}
                data-base-ui-portal=""
              >
                {children}
              </div>,
              lifted.container,
            )
          : null}
    </>
  );
}
