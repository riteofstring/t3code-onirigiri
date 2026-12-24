import type { OnirigiriMinimapPlacement, WorkspaceFocusAnchor } from "@riteofstring/onirigiri";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isGroupGrid, isStripMode } from "./workspaceLayout";
import type { WorkspaceLayoutMode } from "./useWorkspacePanes";

const STORAGE_KEY = "onirigiri-t3:workspace-preferences";
const FOCUS_CAMERA_KEY = "onirigiri-t3:focus-camera";
const FOCUS_CAMERA_X_KEY = "onirigiri-t3:focus-camera-x";
const FOCUS_CAMERA_Y_KEY = "onirigiri-t3:focus-camera-y";
const FOCUS_PLACEMENT_KEY = "onirigiri-t3:focus-placement";
const FOCUS_ANCHOR_KEY = "onirigiri-t3:focus-anchor";

const GROUP_MODE_KEY = "onirigiri-t3:last-group-direction";
const LAYOUT_MODE_KEY = "onirigiri-t3:layout-mode";
const LAYOUT_MODE_CHOSEN_KEY = "onirigiri-t3:layout-mode-chosen";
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
export const MIN_FIT_BREAKPOINT = 640;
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
  { value: "far", label: "Far", width: 240 },
  { value: "medium", label: "Medium", width: 380 },
  { value: "near", label: "Near", width: 560 },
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
export const defaultFlyout: readonly FlyoutItem[] = [];

export const pictureDelayChoices = [
  { value: 400, label: "Fast" },
  { value: 1000, label: "Balanced" },
  { value: 2000, label: "Default" },
] as const;

export const neighbourLoadModes = ["after-chat", "after-composer"] as const;
export type NeighbourLoadMode = (typeof neighbourLoadModes)[number];

export const focusHighlightStyles = ["glide", "fade"] as const;
export type FocusHighlightStyle = (typeof focusHighlightStyles)[number];

export interface WorkspacePreferences {
  flyout?: readonly FlyoutItem[];
  fitWindow: boolean;
  fitBreakpoint: number;
  fitAcross: FitCount;
  fitDown: FitCount;
  focusHighlightStyle: FocusHighlightStyle;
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
  rippleDelete: boolean;
  overviewMinimap: boolean;
  overviewStatuses: boolean;
  groupColors: boolean;
  showMinimap: boolean;
  toolTabs: boolean;
  terminalBelow: boolean;
  keepRecentChats: boolean;
  pictureDelayMs: number;
  neighbourLoadMode: NeighbourLoadMode;
}

const defaults: WorkspacePreferences = {
  fitWindow: false,
  fitBreakpoint: 0,
  fitAcross: 3,
  fitDown: 2,
  focusHighlightStyle: "glide",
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
  rippleDelete: false,
  overviewMinimap: false,
  overviewStatuses: false,
  groupColors: true,
  showMinimap: true,
  toolTabs: true,
  terminalBelow: false,
  keepRecentChats: false,
  pictureDelayMs: 2000,
  neighbourLoadMode: "after-chat",
};

export const DEFAULT_WORKSPACE_PREFERENCES = defaults;

export function parseWorkspacePreferences(raw: string): WorkspacePreferences | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    const preferences = { ...defaults };
    for (const key of Object.keys(defaults) as (keyof WorkspacePreferences)[]) {
      const stored = record[key];
      if (typeof defaults[key] === "boolean" && typeof stored === "boolean")
        Object.assign(preferences, { [key]: stored });
    }
    if (Array.isArray(record.flyout))
      preferences.flyout = record.flyout.filter(
        (item): item is FlyoutItem => typeof item === "string" && Object.hasOwn(flyoutLabels, item),
      );
    const dimension = (size: unknown, minimum: number) =>
      typeof size === "number" && Number.isSafeInteger(size) && size >= minimum ? size : undefined;
    const limit = (size: unknown, minimum: number) => (size === 0 ? 0 : dimension(size, minimum));
    return {
      ...preferences,
      fitBreakpoint: limit(record.fitBreakpoint, MIN_FIT_BREAKPOINT) ?? defaults.fitBreakpoint,
      fitAcross: fitCounts.find((count) => count === record.fitAcross) ?? defaults.fitAcross,
      fitDown: fitCounts.find((count) => count === record.fitDown) ?? defaults.fitDown,
      focusHighlightStyle:
        focusHighlightStyles.find((style) => style === record.focusHighlightStyle) ??
        defaults.focusHighlightStyle,
      overviewZoom:
        overviewZoomChoices.find((choice) => choice.value === record.overviewZoom)?.value ??
        defaults.overviewZoom,
      rowHeight: dimension(record.rowHeight, MIN_ROW_HEIGHT) ?? defaults.rowHeight,
      columnWidth: dimension(record.columnWidth, MIN_COLUMN_WIDTH) ?? defaults.columnWidth,
      maxRowHeight: limit(record.maxRowHeight, MIN_ROW_HEIGHT) ?? defaults.maxRowHeight,
      maxColumnWidth: limit(record.maxColumnWidth, MIN_COLUMN_WIDTH) ?? defaults.maxColumnWidth,
      pictureDelayMs:
        typeof record.pictureDelayMs === "number" &&
        Number.isSafeInteger(record.pictureDelayMs) &&
        record.pictureDelayMs >= 0 &&
        record.pictureDelayMs <= 10_000
          ? record.pictureDelayMs
          : defaults.pictureDelayMs,
      neighbourLoadMode:
        neighbourLoadModes.find((mode) => mode === record.neighbourLoadMode) ??
        defaults.neighbourLoadMode,
    };
  } catch {
    return null;
  }
}

export function formatWorkspacePreferences(preferences: WorkspacePreferences): string {
  return JSON.stringify(preferences, null, 2);
}

function readPreferences(): WorkspacePreferences {
  const stored = readItem(STORAGE_KEY);
  return (stored ? parseWorkspacePreferences(stored) : null) ?? defaults;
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
  const [focusCameraX, setCameraX] = useState<"always" | "if-needed">(() => {
    const stored = readItem(FOCUS_CAMERA_X_KEY);
    if (stored === "always" || stored === "if-needed") return stored;
    return readItem(FOCUS_CAMERA_KEY) === "always" ? "always" : "if-needed";
  });
  const [focusCameraY, setCameraY] = useState<"always" | "if-needed">(() => {
    const stored = readItem(FOCUS_CAMERA_Y_KEY);
    if (stored === "always" || stored === "if-needed") return stored;
    return readItem(FOCUS_CAMERA_KEY) === "if-needed" ? "if-needed" : "always";
  });
  const focusCamera = useMemo(
    () => ({ x: focusCameraX, y: focusCameraY }),
    [focusCameraX, focusCameraY],
  );
  const [placement, setPlacement] = useState(() => readItem(FOCUS_PLACEMENT_KEY));
  const anyAlways = focusCameraX === "always" || focusCameraY === "always";
  const focusPlacement = !anyAlways || placement === "nearest" ? "nearest" : "anchor";
  const changeCameraX = useCallback((next: "always" | "if-needed") => {
    writeItem(FOCUS_CAMERA_X_KEY, next);
    setCameraX(next);
  }, []);
  const changeCameraY = useCallback((next: "always" | "if-needed") => {
    writeItem(FOCUS_CAMERA_Y_KEY, next);
    setCameraY(next);
  }, []);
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
    focusCameraX,
    focusCameraY,
    focusPlacement,
    changeCameraX,
    changeCameraY,
    changePlacement,
  } as const;
}

type GridMode = Exclude<WorkspaceLayoutMode, "strip" | "group-strip">;

function isLayoutMode(value: string | null): value is WorkspaceLayoutMode {
  return value === "freeform" || isGroupGrid(value) || isStripMode(value);
}

function readLayoutSelection(threadGroupsEnabled = false) {
  const requested = new URLSearchParams(window.location.search).get("layout");
  const hasUrlLayout = isLayoutMode(requested);
  const mode = hasUrlLayout ? requested : readItem(LAYOUT_MODE_KEY);
  const lastGroup = readItem(GROUP_MODE_KEY) === "group-columns" ? "group-columns" : "group-rows";
  const groupMode = isGroupGrid(mode) ? mode : lastGroup;
  const explicit = hasUrlLayout || readItem(LAYOUT_MODE_CHOSEN_KEY) === "1";
  const gridMode: GridMode =
    isGroupGrid(mode) || mode === "group-strip"
      ? groupMode
      : !explicit && threadGroupsEnabled
        ? groupMode
        : "freeform";
  return { gridMode, groupMode, strip: isStripMode(mode), explicit } as const;
}

export function useLayoutModePreference(threadGroupsEnabled = false) {
  const [{ gridMode, groupMode, strip, explicit }, setSelection] = useState(() =>
    readLayoutSelection(threadGroupsEnabled),
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const settingsViewRef = useRef<{ scrollTop: number; choice: string | undefined } | null>(null);
  const layoutMode: WorkspaceLayoutMode = strip
    ? isGroupGrid(gridMode)
      ? "group-strip"
      : "strip"
    : gridMode;
  useEffect(() => {
    if (!threadGroupsEnabled || explicit || gridMode !== "freeform") return;
    // oxlint-disable-next-line react/set-state-in-effect -- Adopts Groups layout when Labs Thread groups is enabled before the user explicitly chooses Freeform.
    setSelection((prev) =>
      prev.explicit || prev.gridMode !== "freeform" ? prev : { ...prev, gridMode: prev.groupMode },
    );
  }, [explicit, gridMode, threadGroupsEnabled]);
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
    writeItem(LAYOUT_MODE_CHOSEN_KEY, "1");
    setSelection((prev) => ({
      ...prev,
      explicit: true,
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
