import type { OnirigiriMinimapPlacement, WorkspaceFocusAnchor } from "@riteofstring/onirigiri";
import { useCallback, useEffect, useRef, useState } from "react";

import { isGroupGrid, isStripMode } from "./workspaceLayout";
import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

const STORAGE_KEY = "onirigiri-t3:workspace-preferences";
const FOCUS_CAMERA_KEY = "onirigiri-t3:focus-camera";
const FOCUS_PLACEMENT_KEY = "onirigiri-t3:focus-placement";
const FOCUS_ANCHOR_KEY = "onirigiri-t3:focus-anchor";

const GROUP_MODE_KEY = "onirigiri-t3:last-group-direction";
const LAYOUT_MODE_KEY = "onirigiri-t3:layout-mode";
const MINIMAP_PLACEMENT_KEY = "onirigiri-t3:minimap-placement";
const PANE_PICTURES_KEY = "onirigiri-t3:pane-pictures";
const DEFAULT_MINIMAP_PLACEMENT: OnirigiriMinimapPlacement = {
  corner: "bottom-right",
  widthPx: 220,
  heightPx: 64,
};
export const MIN_COLUMN_WIDTH = 442;
export const DEFAULT_COLUMN_WIDTH = 840;
export const MIN_ROW_HEIGHT = 300;
const DEFAULT_MAX_ROW_HEIGHT = 1200;
const DEFAULT_MAX_COLUMN_WIDTH = 1100;

export function readItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeItem(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

/** Callers read this once per mount: switching modes reloads the window. */
export function panePicturesEnabled() {
  return import.meta.env.MODE !== "all-live" && readItem(PANE_PICTURES_KEY) !== "off";
}

export function setPanePicturesEnabled(enabled: boolean) {
  writeItem(PANE_PICTURES_KEY, enabled ? "on" : "off");
  window.location.reload();
}

export const overviewZoomChoices = [
  { value: "auto", label: "Auto", width: undefined },
  { value: "far", label: "Far", width: 160 },
  { value: "medium", label: "Medium", width: 240 },
  { value: "near", label: "Near", width: 320 },
] as const;

export const fitCounts = [1, 2, 3, 4] as const;
export type FitCount = (typeof fitCounts)[number];

export const flyoutLabels = {
  minimap: "Minimap",
  grid: "Empty slots",
  layout: "Strip / 2D",
  shortcuts: "Keyboard shortcuts",
  overview: "Overview",
  directions: "Direction arrows",
} as const;

type FlyoutItem = keyof typeof flyoutLabels;
export const defaultFlyout: readonly FlyoutItem[] = [
  "minimap",
  "grid",
  "layout",
  "overview",
  "directions",
];

export interface WorkspacePreferences {
  flyout?: readonly FlyoutItem[];
  fitWindow: boolean;
  fitAcross: FitCount;
  fitDown: FitCount;
  overviewZoom: (typeof overviewZoomChoices)[number]["value"];
  rowHeight: number | "viewport";
  maxRowHeight: number;
  columnWidth: number;
  maxColumnWidth: number;
  navigationBar: boolean;
  maximizeAll: boolean;
  maximizeOnePane: boolean;
  showGrid: boolean;
  focusOnClick: boolean;
  overviewMinimap: boolean;
  overviewStatuses: boolean;
  showMinimap: boolean;
  toolTabs: boolean;
  terminalBelow: boolean;
  keepRecentChats: boolean;
}

const defaults: WorkspacePreferences = {
  fitWindow: false,
  fitAcross: 3,
  fitDown: 2,
  overviewZoom: "auto",
  rowHeight: "viewport",
  maxRowHeight: DEFAULT_MAX_ROW_HEIGHT,
  columnWidth: DEFAULT_COLUMN_WIDTH,
  maxColumnWidth: DEFAULT_MAX_COLUMN_WIDTH,
  navigationBar: true,
  maximizeAll: false,
  maximizeOnePane: false,
  showGrid: false,
  focusOnClick: false,
  overviewMinimap: false,
  overviewStatuses: false,
  showMinimap: true,
  toolTabs: true,
  terminalBelow: false,
  keepRecentChats: false,
};

function readPreferences(): WorkspacePreferences {
  try {
    const value: unknown = JSON.parse(readItem(STORAGE_KEY) ?? "null");
    if (typeof value !== "object" || value === null) return defaults;
    const zoom = "overviewZoom" in value ? value.overviewZoom : null;
    const height = "rowHeight" in value ? value.rowHeight : null;
    const maxHeight = "maxRowHeight" in value ? value.maxRowHeight : null;
    const width = "columnWidth" in value ? value.columnWidth : null;
    const maxWidth = "maxColumnWidth" in value ? value.maxColumnWidth : null;
    const navigationBar = "navigationBar" in value ? value.navigationBar : null;
    const maximizeAll = "maximizeAll" in value ? value.maximizeAll : null;
    const maximizeOnePane = "maximizeOnePane" in value ? value.maximizeOnePane : null;
    const showGrid = "showGrid" in value ? value.showGrid : null;
    const focusOnClick = "focusOnClick" in value ? value.focusOnClick : null;
    const showMinimap = "showMinimap" in value ? value.showMinimap : null;
    const toolTabs = "toolTabs" in value ? value.toolTabs : null;
    const terminalBelow = "terminalBelow" in value ? value.terminalBelow : null;
    const keepRecentChats = "keepRecentChats" in value ? value.keepRecentChats : null;
    const flyout = "flyout" in value ? value.flyout : null;
    return {
      ...(Array.isArray(flyout)
        ? {
            flyout: flyout.filter(
              (item): item is FlyoutItem =>
                typeof item === "string" && Object.hasOwn(flyoutLabels, item),
            ),
          }
        : {}),
      fitWindow: "fitWindow" in value && value.fitWindow === true,
      fitAcross:
        fitCounts.find((count) => "fitAcross" in value && count === value.fitAcross) ??
        defaults.fitAcross,
      fitDown:
        fitCounts.find((count) => "fitDown" in value && count === value.fitDown) ??
        defaults.fitDown,
      overviewZoom: overviewZoomChoices.find((choice) => choice.value === zoom)?.value ?? "auto",
      rowHeight:
        typeof height === "number" && Number.isSafeInteger(height) && height >= MIN_ROW_HEIGHT
          ? height
          : "viewport",
      maxRowHeight:
        typeof maxHeight === "number" &&
        Number.isSafeInteger(maxHeight) &&
        (maxHeight === 0 || maxHeight >= MIN_ROW_HEIGHT)
          ? maxHeight
          : DEFAULT_MAX_ROW_HEIGHT,
      columnWidth:
        typeof width === "number" && Number.isSafeInteger(width) && width >= MIN_COLUMN_WIDTH
          ? width
          : DEFAULT_COLUMN_WIDTH,
      maxColumnWidth:
        typeof maxWidth === "number" &&
        Number.isSafeInteger(maxWidth) &&
        (maxWidth === 0 || maxWidth >= MIN_COLUMN_WIDTH)
          ? maxWidth
          : DEFAULT_MAX_COLUMN_WIDTH,
      navigationBar: navigationBar !== false,
      maximizeAll: maximizeAll === true,
      maximizeOnePane: maximizeOnePane === true,
      showGrid: showGrid === true,
      focusOnClick: focusOnClick === true,
      overviewMinimap: "overviewMinimap" in value && value.overviewMinimap === true,
      overviewStatuses: "overviewStatuses" in value && value.overviewStatuses === true,
      showMinimap: showMinimap !== false,
      toolTabs: toolTabs !== false,
      terminalBelow: terminalBelow === true,
      keepRecentChats: keepRecentChats === true,
    };
  } catch {
    return defaults;
  }
}

export function useWorkspacePreferences() {
  const [preferences, setPreferences] = useState(readPreferences);
  const update = useCallback((change: Partial<WorkspacePreferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...change };
      writeItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [preferences, update] as const;
}

export const AUTO_CENTER_WIDTH = 1600;

type FocusMode = WorkspaceFocusAnchor | "auto";

export function useFocusAnchorPreference(stageWidth: number) {
  const [focusCamera, setCamera] = useState<"always" | "if-needed">(() =>
    readItem(FOCUS_CAMERA_KEY) === "if-needed" ? "if-needed" : "always",
  );
  const [focusPlacement, setPlacement] = useState<"anchor" | "nearest">(() =>
    readItem(FOCUS_PLACEMENT_KEY) === "nearest" ? "nearest" : "anchor",
  );
  const changeCamera = (next: typeof focusCamera) => {
    writeItem(FOCUS_CAMERA_KEY, next);
    setCamera(next);
  };
  const changePlacement = useCallback((next: typeof focusPlacement) => {
    writeItem(FOCUS_PLACEMENT_KEY, next);
    setPlacement(next);
  }, []);
  const [mode, setMode] = useState<FocusMode>(() => {
    const stored = readItem(FOCUS_ANCHOR_KEY);
    return stored === "start" || stored === "center" ? stored : "auto";
  });
  const changeMode = useCallback(
    (next: FocusMode) => {
      changePlacement("anchor");
      writeItem(FOCUS_ANCHOR_KEY, next);
      setMode(next);
    },
    [changePlacement],
  );
  const automatic = mode === "auto";
  const focusAnchor = automatic ? (stageWidth >= AUTO_CENTER_WIDTH ? "center" : "start") : mode;
  return {
    automatic,
    focusAnchor,
    changeMode,
    focusCamera,
    focusPlacement,
    changeCamera,
    changePlacement,
  } as const;
}

type GridMode = Exclude<WorkspaceLayoutMode, "strip" | "group-strip">;

function isLayoutMode(value: string | null): value is WorkspaceLayoutMode {
  return value === "freeform" || isGroupGrid(value) || isStripMode(value);
}

function readLayoutSelection() {
  const requested = new URLSearchParams(window.location.search).get("layout");
  const mode = isLayoutMode(requested) ? requested : readItem(LAYOUT_MODE_KEY);
  const lastGroup = readItem(GROUP_MODE_KEY) === "group-columns" ? "group-columns" : "group-rows";
  const groupMode = isGroupGrid(mode) ? mode : lastGroup;
  const gridMode: GridMode = isGroupGrid(mode) || mode === "group-strip" ? groupMode : "freeform";
  return { gridMode, groupMode, strip: isStripMode(mode) } as const;
}

export function useLayoutModePreference() {
  const [{ gridMode, groupMode, strip }, setSelection] = useState(readLayoutSelection);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const settingsViewRef = useRef<{ scrollTop: number; choice: string | undefined } | null>(null);
  const layoutMode: WorkspaceLayoutMode = strip
    ? isGroupGrid(gridMode)
      ? "group-strip"
      : "strip"
    : gridMode;
  useEffect(() => {
    writeItem(LAYOUT_MODE_KEY, layoutMode);
    writeItem(GROUP_MODE_KEY, groupMode);
    const url = new URL(window.location.href);
    if (isLayoutMode(url.searchParams.get("layout"))) {
      url.searchParams.delete("layout");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [layoutMode, groupMode]);
  const onGridModeChange = (next: GridMode) => {
    setSelection((prev) => ({
      ...prev,
      gridMode: next,
      groupMode: isGroupGrid(next) ? next : prev.groupMode,
    }));
  };
  return {
    layoutMode,
    gridMode,
    groupMode,
    strip,
    onGridModeChange,
    onToggleStrip: () => setSelection((prev) => ({ ...prev, strip: !prev.strip })),
    advancedOpen,
    onAdvancedOpenChange: (open: boolean) => {
      if (open) settingsViewRef.current = null;
      setAdvancedOpen(open);
    },
    showHints,
    setShowHints,
    settingsViewRef,
  };
}

export function useMinimapPlacement() {
  const [placement, setPlacement] = useState((): Partial<OnirigiriMinimapPlacement> => {
    try {
      const value: unknown = JSON.parse(readItem(MINIMAP_PLACEMENT_KEY) ?? "null");
      return typeof value === "object" && value !== null ? value : DEFAULT_MINIMAP_PLACEMENT;
    } catch {
      return DEFAULT_MINIMAP_PLACEMENT;
    }
  });
  const update = useCallback((next: OnirigiriMinimapPlacement) => {
    setPlacement(next);
    writeItem(MINIMAP_PLACEMENT_KEY, JSON.stringify(next));
  }, []);
  return [placement, update] as const;
}
