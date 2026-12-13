import { createContext, useContext } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { isPaneTerminalId } from "./terminalOwnership";
import { isThreadPoppedOut } from "./threadPopoutStore";
import { selectThreadRightPanelState, useRightPanelStore } from "./rightPanelStore";

export type SurfaceNavigation = Pick<
  ReturnType<typeof useRightPanelStore.getState>,
  | "open"
  | "openFile"
  | "openAttachment"
  | "openPullRequest"
  | "openTerminal"
  | "openDevice"
  | "renameDevice"
  | "closeSurface"
  | "close"
  | "openProactive"
  | "getUserActionRevision"
  | "splitTerminal"
  | "activateTerminal"
  | "closeTerminal"
  | "reconcileBrowserSurfaces"
> & {
  openBrowser: (ref: ScopedThreadRef, tabId: string | null, automatic?: boolean) => void;
  hasSurface: (ref: ScopedThreadRef, surfaceId: string) => boolean;
  toggleSidePane?: (ref: ScopedThreadRef) => void;
  toggleTerminal?: (ref: ScopedThreadRef) => boolean;
  terminalShown?: {
    subscribe: (listener: () => void) => () => void;
    get: (ref: ScopedThreadRef) => boolean;
  };
};

export const SurfaceNavigationContext = createContext<SurfaceNavigation | null>(null);

let pageNavigation: SurfaceNavigation | null = null;

/** Routes page-lifetime services, such as agent-opened previews, through a host's own surfaces. */
export function setPageSurfaceNavigation(navigation: SurfaceNavigation | null): void {
  pageNavigation = navigation;
}

export function isWorkspaceTerminal(threadRef: ScopedThreadRef, terminalId: string): boolean {
  return (
    isPaneTerminalId(terminalId) ||
    pageNavigation?.hasSurface(threadRef, `terminal:${terminalId}`) === true
  );
}

export function readPageSurfaceNavigation(threadRef: ScopedThreadRef): SurfaceNavigation | null {
  return pageNavigation && !isThreadPoppedOut(threadRef) ? pageNavigation : null;
}

// A pop-out owns new reveals, but closing a session must also clear its existing workspace pane.
export const reconcilePageBrowserSurfaces: SurfaceNavigation["reconcileBrowserSurfaces"] = (
  ...args
) => {
  pageNavigation?.reconcileBrowserSurfaces(...args);
  if (!pageNavigation || isThreadPoppedOut(args[0])) {
    useRightPanelStore.getState().reconcileBrowserSurfaces(...args);
  }
};

type RightPanelStore = ReturnType<typeof useRightPanelStore.getState>;
type RightPanelAction = Exclude<
  keyof SurfaceNavigation,
  "hasSurface" | "toggleSidePane" | "toggleTerminal" | "terminalShown"
>;

// Reads the store on every call, so an action replaced with setState is the one that runs.
const storeAction = <Key extends RightPanelAction>(key: Key): RightPanelStore[Key] =>
  ((...args: never[]) =>
    (useRightPanelStore.getState()[key] as (...args: never[]) => unknown)(
      ...args,
    )) as RightPanelStore[Key];

const nativeNavigation: SurfaceNavigation = {
  open: storeAction("open"),
  openBrowser: storeAction("openBrowser"),
  openFile: storeAction("openFile"),
  openAttachment: storeAction("openAttachment"),
  openPullRequest: storeAction("openPullRequest"),
  openTerminal: storeAction("openTerminal"),
  openDevice: storeAction("openDevice"),
  renameDevice: storeAction("renameDevice"),
  closeSurface: storeAction("closeSurface"),
  close: storeAction("close"),
  openProactive: storeAction("openProactive"),
  getUserActionRevision: storeAction("getUserActionRevision"),
  splitTerminal: storeAction("splitTerminal"),
  activateTerminal: storeAction("activateTerminal"),
  closeTerminal: storeAction("closeTerminal"),
  reconcileBrowserSurfaces: storeAction("reconcileBrowserSurfaces"),
  hasSurface: (ref, id) =>
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref).surfaces.some(
      (surface) => surface.id === id,
    ),
};

export function useSurfaceNavigation(): SurfaceNavigation {
  return useContext(SurfaceNavigationContext) ?? nativeNavigation;
}

export function useHasSurfaceNavigation(): boolean {
  return useContext(SurfaceNavigationContext) !== null;
}
