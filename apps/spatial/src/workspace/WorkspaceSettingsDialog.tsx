import type { WorkspaceFocusAnchor } from "@riteofstring/onirigiri";
import { useId, useState, type RefObject, type CSSProperties } from "react";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogPanel,
  DialogTitle,
  DialogDescription,
} from "@t3tools/web/src/components/ui/dialog";
import { Button } from "@t3tools/web/src/components/ui/button";
import { Input } from "@t3tools/web/src/components/ui/input";
import { Switch } from "@t3tools/web/src/components/ui/switch";
import { Toggle, ToggleGroup } from "@t3tools/web/src/components/ui/toggle-group";

import {
  DEFAULT_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  MIN_ROW_HEIGHT,
  overviewZoomChoices,
  panePicturesEnabled,
  setPanePicturesEnabled,
  type WorkspacePreferences,
  type useLayoutModePreference,
} from "./useWorkspacePreferences";

export interface WorkspaceSettings extends ReturnType<typeof useLayoutModePreference> {
  focusAnchor: WorkspaceFocusAnchor;
  onToggleAnchor: () => void;
  preferences: WorkspacePreferences;
  focusedRowHeight: number | null;
  maxRowHeight: number | null;
  maxColumnWidth: number | null;
  onPreferencesChange: (change: Partial<WorkspacePreferences>) => void;
}

function Setting({
  label,
  detail,
  checked,
  change,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  change: (next: boolean) => void;
}) {
  const detailId = useId();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5 text-sm">
      <span>
        {label}
        {detail && (
          <span id={detailId} className="block text-xs text-muted-foreground">
            {detail}
          </span>
        )}
      </span>
      <Switch
        aria-label={label}
        aria-describedby={detail ? detailId : undefined}
        checked={checked}
        onCheckedChange={change}
      />
    </label>
  );
}

const layoutDescriptions = {
  "group-rows":
    "Each sidebar group gets a row, with conversations side by side. Ungrouped chats appear below.",
  "group-columns":
    "Each sidebar group gets a column, with conversations stacked vertically. Ungrouped chats appear on the right.",
  rows: "Each project in the Projects menu gets a row, combining its sidebar groups.",
  strip: "All chats share one horizontal row.",
};

export function WorkspaceSettingsDialog({
  focusAnchor,
  onToggleAnchor,
  preferences,
  focusedRowHeight,
  maxRowHeight,
  maxColumnWidth,
  onPreferencesChange: update,
  layoutMode,
  groupMode,
  activeMode,
  onLayoutModeChange,
  advancedOpen,
  onAdvancedOpenChange,
  triggerRef,
  onShortcuts,
}: WorkspaceSettings & {
  triggerRef: RefObject<HTMLButtonElement | null>;
  onShortcuts: () => void;
}) {
  const [pictures] = useState(panePicturesEnabled);
  const grouped = layoutMode === "group-rows" || layoutMode === "group-columns";
  const height = preferences.maximizeAll ? "viewport" : (focusedRowHeight ?? preferences.rowHeight);
  const capped =
    layoutMode !== "strip" &&
    preferences.maxRowHeight > 0 &&
    maxRowHeight === preferences.maxRowHeight;
  return (
    <Dialog open={advancedOpen} onOpenChange={onAdvancedOpenChange}>
      <DialogPopup finalFocus={triggerRef} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Workspace settings</DialogTitle>
          <DialogDescription>
            {layoutMode === activeMode
              ? "Arrange your panes and adjust how they open and move."
              : "Your new layout will appear when you close this dialog."}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4 text-sm">
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">Layout</h3>
                <ToggleGroup
                  aria-label="Workspace layout"
                  value={[grouped ? "groups" : layoutMode]}
                  onValueChange={([value]) => {
                    if (value === "groups") onLayoutModeChange(groupMode);
                    if (value === "strip" || value === "rows") onLayoutModeChange(value);
                  }}
                >
                  <Toggle value="rows">Projects</Toggle>
                  <Toggle value="groups">Groups</Toggle>
                  <Toggle value="strip">Strip</Toggle>
                </ToggleGroup>
              </div>
              {grouped && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Group direction</span>
                  <ToggleGroup
                    aria-label="Group direction"
                    value={[layoutMode]}
                    onValueChange={([value]) => {
                      if (value === "group-rows" || value === "group-columns")
                        onLayoutModeChange(value);
                    }}
                  >
                    <Toggle value="group-rows">Rows</Toggle>
                    <Toggle value="group-columns">Columns</Toggle>
                  </ToggleGroup>
                </div>
              )}
              <p className="text-xs text-muted-foreground">{layoutDescriptions[layoutMode]}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Overview zoom</span>
                <ToggleGroup
                  aria-label="Overview zoom"
                  value={[preferences.overviewZoom]}
                  onValueChange={([value]) => {
                    const choice = overviewZoomChoices.find((item) => item.value === value);
                    if (choice) update({ overviewZoom: choice.value });
                  }}
                >
                  {overviewZoomChoices.map((choice) => (
                    <Toggle key={choice.value} value={choice.value}>
                      {choice.label}
                    </Toggle>
                  ))}
                </ToggleGroup>
              </div>
            </section>
            <section className="space-y-3 border-t pt-4">
              <h3 className="font-medium">Pane size</h3>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <RowHeightControl
                  height={height}
                  maximum={maxRowHeight}
                  capped={capped}
                  onChange={(rowHeight) => update({ rowHeight, maximizeAll: false })}
                />
                {layoutMode !== "strip" && (
                  <MaxSizeControl
                    label="Max"
                    ariaLabel="Maximum row height in pixels"
                    minimum={MIN_ROW_HEIGHT}
                    size={preferences.maxRowHeight}
                    onChange={(maxRowHeight) => update({ maxRowHeight })}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <ColumnWidthControl
                  width={preferences.columnWidth}
                  maximum={maxColumnWidth}
                  onChange={(columnWidth) => update({ columnWidth, maximizeAll: false })}
                />
                <MaxSizeControl
                  label="Max"
                  ariaLabel="Maximum column width in pixels"
                  minimum={MIN_COLUMN_WIDTH}
                  size={preferences.maxColumnWidth}
                  onChange={(maxColumnWidth) => update({ maxColumnWidth })}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Double-click a slider to reset it. Set a maximum to 0 to remove the limit.
              </p>
            </section>
            <section className="border-t pt-3">
              <h3 className="mb-1 font-medium">Navigation</h3>
              <Setting
                label="Show navigation bar"
                checked={preferences.navigationBar}
                change={(navigationBar) => update({ navigationBar })}
              />
              <Setting
                label="Focus pane on click"
                checked={preferences.focusOnClick}
                change={(focusOnClick) => update({ focusOnClick })}
              />
              <Setting
                label="Center the focused pane"
                checked={focusAnchor === "center"}
                change={onToggleAnchor}
              />
              <Button size="sm" variant="outline" className="mt-1" onClick={onShortcuts}>
                Keyboard shortcuts
              </Button>
            </section>
            <section className="border-t pt-3">
              <h3 className="mb-1 font-medium">Pane behavior</h3>
              <Setting
                label="Open tools as tabs"
                detail="Group files, diffs and pull requests beside their chat."
                checked={preferences.toolTabs}
                change={(toolTabs) => update({ toolTabs })}
              />
              <Setting
                label="Open terminals below their chat"
                checked={preferences.terminalBelow}
                change={(terminalBelow) => update({ terminalBelow })}
              />
              <Setting
                label="Maximize one pane"
                detail="Leave the other panes at their current size."
                checked={preferences.maximizeOnePane}
                change={(maximizeOnePane) => update({ maximizeOnePane })}
              />
            </section>
            <section className="border-t pt-3">
              <h3 className="mb-1 font-medium">Performance</h3>
              <Setting
                label="Keep recent chats loaded"
                detail="Keep the eight most recent chats loaded instead of nearby chats."
                checked={preferences.keepRecentChats}
                change={(keepRecentChats) => update({ keepRecentChats })}
              />
              <Setting
                label="Pane pictures"
                detail="Use snapshots for smoother motion. Changing this reloads the app."
                checked={pictures}
                change={setPanePicturesEnabled}
              />
            </section>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function rowHeightRange(height: WorkspacePreferences["rowHeight"], maximum: number | null) {
  const max = maximum ?? MIN_ROW_HEIGHT;
  const min = Math.min(MIN_ROW_HEIGHT, max);
  const value = Math.max(min, Math.min(max, height === "viewport" ? max : height));
  return { min, max, value };
}

function clampColumnWidth(width: number, maximum: number | null) {
  const max = Math.max(MIN_COLUMN_WIDTH, maximum ?? MIN_COLUMN_WIDTH);
  return Math.max(MIN_COLUMN_WIDTH, Math.min(max, width));
}

function RowHeightControl({
  height,
  maximum,
  capped,
  onChange,
}: {
  height: WorkspacePreferences["rowHeight"];
  maximum: number | null;
  capped: boolean;
  onChange: (height: WorkspacePreferences["rowHeight"]) => void;
}) {
  const { min, max, value } = rowHeightRange(height, maximum);
  const progress = max === min ? 100 : ((value - min) / (max - min)) * 100;
  return (
    <label
      className="spatial-workspace-controls__field"
      title="Shows the focused row. Changing it sets every row. Double-click to reset."
    >
      <span>Row height</span>
      <span className="spatial-workspace-controls__height">
        <input
          className="settings-slider w-full"
          type="range"
          min={min}
          max={max}
          step={1}
          disabled={maximum === null || min === max}
          aria-label="Row height in pixels"
          aria-description="Applies to all rows and leaves full screen panes. The maximum follows the view height."
          aria-valuetext={value === max && !capped ? "Full view height" : `${value} pixels`}
          value={value}
          style={
            {
              "--settings-slider-progress": `${progress}%`,
              "--settings-slider-fill-offset": `${0.5 - progress / 100}rem`,
            } as CSSProperties
          }
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (next !== value) onChange(next === max ? "viewport" : next);
          }}
          onDoubleClick={() => onChange("viewport")}
        />
      </span>
      <span className="spatial-workspace-controls__height-value" aria-hidden="true">
        {value === max && !capped ? "Full view" : `${value}px`}
      </span>
    </label>
  );
}

function MaxSizeControl({
  label,
  ariaLabel,
  minimum,
  size,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  minimum: number;
  size: number;
  onChange: (size: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = Number(draft);
    if (!Number.isFinite(next) || next < 0) return;
    const rounded = Math.round(next);
    onChange(rounded === 0 ? 0 : Math.max(minimum, rounded));
  };
  return (
    <label className="spatial-workspace-controls__field">
      <span>{label}</span>
      <Input
        nativeInput
        size="sm"
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        className="w-16 text-xs"
        aria-label={ariaLabel}
        aria-description="0 turns the limit off."
        value={draft ?? String(size)}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape" && draft !== null) {
            event.preventDefault();
            event.stopPropagation();
            setDraft(null);
          }
        }}
      />
      <span aria-hidden="true">{size === 0 ? "Off" : "px"}</span>
    </label>
  );
}

function ColumnWidthControl({
  width,
  maximum,
  onChange,
}: {
  width: number;
  maximum: number | null;
  onChange: (width: number) => void;
}) {
  const max = Math.max(MIN_COLUMN_WIDTH, maximum ?? MIN_COLUMN_WIDTH);
  const value = clampColumnWidth(width, maximum);
  const progress =
    max === MIN_COLUMN_WIDTH ? 100 : ((value - MIN_COLUMN_WIDTH) / (max - MIN_COLUMN_WIDTH)) * 100;
  return (
    <label
      className="spatial-workspace-controls__field"
      title="Sets the width of every column. Double-click to reset."
    >
      <span>Column width</span>
      <span className="spatial-workspace-controls__height">
        <input
          className="settings-slider w-full"
          type="range"
          min={MIN_COLUMN_WIDTH}
          max={max}
          step={1}
          disabled={maximum === null || max === MIN_COLUMN_WIDTH}
          aria-label="Column width in pixels"
          aria-description="Applies to all columns and leaves full screen panes. The maximum is half the view width."
          aria-valuetext={`${value} pixels`}
          value={value}
          style={
            {
              "--settings-slider-progress": `${progress}%`,
              "--settings-slider-fill-offset": `${0.5 - progress / 100}rem`,
            } as CSSProperties
          }
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (next !== value) onChange(next);
          }}
          onDoubleClick={() => onChange(DEFAULT_COLUMN_WIDTH)}
        />
      </span>
      <span className="spatial-workspace-controls__height-value" aria-hidden="true">
        {`${value}px`}
      </span>
    </label>
  );
}
