import { useState, type RefObject, type CSSProperties } from "react";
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
import { WorkspaceOptions } from "./WorkspaceOptions";
import { Toggle, ToggleGroup } from "@t3tools/web/src/components/ui/toggle-group";

import {
  DEFAULT_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  MIN_ROW_HEIGHT,
  overviewZoomChoices,
  type WorkspacePreferences,
  type useFocusAnchorPreference,
  type useLayoutModePreference,
} from "./useWorkspacePreferences";

export interface WorkspaceSettings extends ReturnType<typeof useLayoutModePreference> {
  alignment: ReturnType<typeof useFocusAnchorPreference>;
  preferences: WorkspacePreferences;
  focusedRowHeight: number | null;
  maxRowHeight: number | null;
  maxColumnWidth: number | null;
  onPreferencesChange: (change: Partial<WorkspacePreferences>) => void;
}

function LayoutPreview({ mode }: { mode: WorkspaceSettings["layoutMode"] }) {
  const columns = mode === "group-columns";
  return (
    <svg aria-hidden="true" viewBox="0 0 60 32" fill="currentColor">
      {mode === "strip" ? (
        <>
          <rect x="1" y="3" width="17" height="26" rx="3" />
          <rect x="21" y="3" width="18" height="26" rx="3" />
          <rect x="42" y="3" width="17" height="26" rx="3" />
        </>
      ) : mode === "rows" ? (
        <>
          {[2, 18].map((y) => (
            <g key={y} transform={`translate(1 ${y})`}>
              <path d="M0 2Q0 0 2 0h4l2 2h6q2 0 2 2v6q0 2-2 2H2Q0 12 0 10Z" />
              <rect x="20" width="17" height="12" rx="2" opacity=".56" />
              <rect x="40" width={y === 2 ? 18 : 11} height="12" rx="2" opacity=".56" />
            </g>
          ))}
        </>
      ) : columns ? (
        [2, 32].map((x) => (
          <g key={x} transform={`translate(${x} 1)`}>
            <rect width="26" height="3" rx="1.5" />
            <rect y="6" width="26" height="11" rx="2" opacity=".6" />
            <rect y="20" width="26" height="10" rx="2" opacity=".6" />
          </g>
        ))
      ) : (
        [2, 18].map((y) => (
          <g key={y} transform={`translate(1 ${y})`}>
            <rect width="3" height="12" rx="1.5" />
            <rect x="6" width="24" height="12" rx="2" opacity=".6" />
            <rect x="33" width="25" height="12" rx="2" opacity=".6" />
          </g>
        ))
      )}
    </svg>
  );
}

function LayoutChoices({
  layoutMode,
  groupMode,
  onLayoutModeChange,
}: Pick<WorkspaceSettings, "layoutMode" | "groupMode" | "onLayoutModeChange">) {
  const grouped = layoutMode === "group-rows" || layoutMode === "group-columns";
  return (
    <>
      <ToggleGroup
        variant="default"
        className="spatial-layout-choices"
        aria-label="Workspace layout"
        value={[grouped ? "groups" : layoutMode]}
        onValueChange={([value]) => {
          if (value === "groups") onLayoutModeChange(groupMode);
          if (value === "strip" || value === "rows") onLayoutModeChange(value);
        }}
      >
        <Toggle value="rows" title="One row per project">
          <LayoutPreview mode="rows" />
          Projects
        </Toggle>
        <Toggle value="groups" title="One row or column per sidebar group">
          <LayoutPreview mode={groupMode} />
          Groups
        </Toggle>
        <Toggle value="strip" title="All chats in one horizontal row">
          <LayoutPreview mode="strip" />
          Strip
        </Toggle>
      </ToggleGroup>
      {grouped && (
        <div className="spatial-settings-row">
          <span>Group direction</span>
          <ToggleGroup
            aria-label="Group direction"
            value={[layoutMode]}
            onValueChange={([value]) => {
              if (value === "group-rows" || value === "group-columns") onLayoutModeChange(value);
            }}
          >
            <Toggle value="group-rows">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              >
                <rect x="1.5" y="2" width="13" height="4.5" rx="1" />
                <rect x="1.5" y="9.5" width="13" height="4.5" rx="1" />
              </svg>
              Rows
            </Toggle>
            <Toggle value="group-columns">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
              >
                <rect x="2" y="1.5" width="4.5" height="13" rx="1" />
                <rect x="9.5" y="1.5" width="4.5" height="13" rx="1" />
              </svg>
              Columns
            </Toggle>
          </ToggleGroup>
        </div>
      )}
    </>
  );
}

export function WorkspaceSettingsDialog({
  alignment,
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
  const height = preferences.maximizeAll ? "viewport" : (focusedRowHeight ?? preferences.rowHeight);
  const capped =
    layoutMode !== "strip" &&
    preferences.maxRowHeight > 0 &&
    maxRowHeight === preferences.maxRowHeight;
  return (
    <Dialog open={advancedOpen} onOpenChange={onAdvancedOpenChange}>
      <DialogPopup finalFocus={triggerRef} className="spatial-settings max-w-xl">
        <DialogHeader>
          <DialogTitle>Workspace settings</DialogTitle>
          {layoutMode !== activeMode && (
            <DialogDescription role="status">
              Layout applies when you close settings.
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogPanel className={alignment.automatic ? undefined : "max-sm:space-y-2 max-sm:pb-3"}>
          <section className="spatial-settings-layout">
            <LayoutChoices
              layoutMode={layoutMode}
              groupMode={groupMode}
              onLayoutModeChange={onLayoutModeChange}
            />
            <div className="spatial-settings-row">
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
          <section className="spatial-settings-sizes" aria-label="Pane size">
            <div className="spatial-settings-row">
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
            <div className="spatial-settings-row">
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
          </section>
          <WorkspaceOptions
            preferences={preferences}
            onPreferencesChange={update}
            alignment={alignment}
          />
          {!alignment.automatic && (
            <div className="spatial-settings-row">
              <span>Pane alignment</span>
              <ToggleGroup
                aria-label="Pane alignment"
                value={[alignment.focusAnchor]}
                onValueChange={([value]) => {
                  if (value === "start" || value === "center") alignment.changeMode(value);
                }}
              >
                <Toggle value="start">Left</Toggle>
                <Toggle value="center">Center</Toggle>
              </ToggleGroup>
            </div>
          )}
          <div className="spatial-settings-footer">
            <Button
              size="sm"
              variant="ghost-muted"
              onClick={onShortcuts}
              aria-label="Keyboard shortcuts"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              >
                <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
                <path d="M4.5 6.5h.01M7 6.5h.01M9.5 6.5h.01M12 6.5h.01M5 9.5h6" />
              </svg>
              Shortcuts
            </Button>
            <span>Changing pane pictures reloads the app.</span>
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
    <label className="spatial-workspace-controls__field" title="Set to 0 to remove the limit.">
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
