import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@t3tools/web/src/components/ui/button";
import { Input } from "@t3tools/web/src/components/ui/input";
import { WorkspaceOptions } from "./WorkspaceOptions";
import { isGroupGrid } from "./workspaceLayout";
import { Toggle, ToggleGroup } from "@t3tools/web/src/components/ui/toggle-group";

import {
  AUTO_CENTER_WIDTH,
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
    <svg aria-hidden="true" data-layout={mode} viewBox="0 0 60 32" fill="currentColor">
      {mode === "strip" ? (
        <g opacity=".65">
          <rect x="1" y="3" width="17" height="26" rx="3" />
          <rect x="21" y="3" width="18" height="26" rx="3" />
          <rect x="42" y="3" width="17" height="26" rx="3" />
        </g>
      ) : mode === "freeform" ? (
        <>
          <rect x="1" y="2" width="22" height="15" rx="2" opacity=".75" />
          <rect x="28" y="1" width="13" height="9" rx="2" opacity=".6" />
          <rect x="28" y="14" width="30" height="16" rx="2" opacity=".6" />
          <rect x="11" y="21" width="12" height="9" rx="2" opacity=".6" />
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

export function gridLabel(gridMode: WorkspaceSettings["gridMode"]) {
  return isGroupGrid(gridMode)
    ? "Sidebar groups"
    : gridMode === "freeform"
      ? "Freeform"
      : "Projects";
}

function LayoutChoices({
  gridMode,
  strip,
  onToggleStrip,
  groupMode,
  onGridModeChange,
}: Pick<
  WorkspaceSettings,
  "gridMode" | "strip" | "onToggleStrip" | "groupMode" | "onGridModeChange"
>) {
  const grouped = isGroupGrid(gridMode);
  const gridName = gridLabel(gridMode);
  return (
    <>
      <div className="spatial-layout-choices" data-strip={strip}>
        <ToggleGroup
          variant="default"
          aria-label={strip ? "Strip order and return grid" : "Organize by"}
          value={[grouped ? "groups" : gridMode]}
          onValueChange={([value]) => {
            if (value === "groups") onGridModeChange(groupMode);
            if (value === "rows" || value === "freeform") onGridModeChange(value);
          }}
        >
          <Toggle
            value="rows"
            data-layout-choice="rows"
            aria-label="Projects"
            aria-description={
              strip ? "Use the standard strip and return to Projects" : "One row per project folder"
            }
          >
            <LayoutPreview mode="rows" />
            Projects<small>By folder</small>
          </Toggle>
          <Toggle
            value="groups"
            data-layout-choice="groups"
            aria-label="Sidebar groups"
            aria-description={
              strip
                ? "Use sidebar order and return to Sidebar groups"
                : "Moving chats updates the sidebar and keeps their working folders"
            }
          >
            <LayoutPreview mode={grouped ? gridMode : groupMode} />
            <span>
              <span className="spatial-group-prefix">Sidebar </span>Groups
            </span>
            <small>{strip ? "Sidebar order" : "Syncs moves"}</small>
          </Toggle>
          <Toggle
            value="freeform"
            data-layout-choice="freeform"
            aria-label="Freeform"
            aria-description={
              strip
                ? "Use the standard strip and return to Freeform"
                : "Arrange panes independently of the sidebar"
            }
          >
            <LayoutPreview mode="freeform" />
            Freeform<small>Independent</small>
          </Toggle>
        </ToggleGroup>
        <Toggle
          data-layout-choice="strip"
          pressed={strip}
          onPressedChange={onToggleStrip}
          aria-label="Strip"
          aria-description={
            strip
              ? `Turn off to return to ${gridName}`
              : "Show one horizontal row without changing sidebar groups"
          }
        >
          <LayoutPreview mode="strip" />
          Strip<small>{strip ? "On" : "Off"} · One row</small>
        </Toggle>
      </div>
      {strip ? (
        <small role="status">
          {grouped
            ? "Strip follows sidebar order. Moves leave groups unchanged."
            : "Strip shows all panes in one row."}{" "}
          Turn off Strip to return to {gridName}.
        </small>
      ) : grouped ? (
        <small>Moving panes updates sidebar groups. Working folders stay the same.</small>
      ) : gridMode === "freeform" ? (
        <small>Arrange panes independently of the sidebar.</small>
      ) : null}
      {grouped && !strip && (
        <div className="spatial-settings-row">
          <span>Group direction</span>
          <ToggleGroup
            aria-label="Group direction"
            value={[gridMode]}
            onValueChange={([value]) => {
              if (value === "group-rows" || value === "group-columns") onGridModeChange(value);
            }}
          >
            <Toggle value="group-rows" data-layout-choice="group-rows">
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
            <Toggle value="group-columns" data-layout-choice="group-columns">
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

function PaneAlignment({ alignment }: Pick<WorkspaceSettings, "alignment">) {
  const { automatic, focusAnchor, changeMode } = alignment;
  const position = focusAnchor === "start" ? "Left" : "Center";
  return (
    <div className="spatial-settings-row spatial-alignment">
      <span>
        Pane alignment{automatic && <span className="spatial-alignment-result"> · {position}</span>}
      </span>
      <small>Auto centers in workspaces {AUTO_CENTER_WIDTH} px or wider.</small>
      <ToggleGroup
        aria-label="Pane alignment"
        aria-description={`Auto aligns left below ${AUTO_CENTER_WIDTH} pixels of workspace width and centers on wider workspaces.`}
        value={[automatic ? "auto" : focusAnchor]}
        onValueChange={([value]) => {
          if (value === "auto" || value === "start" || value === "center") changeMode(value);
        }}
      >
        <Toggle
          value="auto"
          aria-label="Auto alignment"
          aria-description={automatic ? `Currently ${position}` : undefined}
        >
          Auto
        </Toggle>
        <Toggle value="start">Left</Toggle>
        <Toggle value="center">Center</Toggle>
      </ToggleGroup>
    </div>
  );
}

export function WorkspaceSettingsPane({
  alignment,
  preferences,
  focusedRowHeight,
  maxRowHeight,
  maxColumnWidth,
  onPreferencesChange: update,
  groupMode,
  gridMode,
  strip,
  onToggleStrip,
  onGridModeChange,
  showHints,
  setShowHints,
  settingsViewRef,
  id,
  onClose,
  onShortcuts,
}: WorkspaceSettings & {
  id: string;
  onClose: () => void;
  onShortcuts: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const view = settingsViewRef.current;
    if (!view) closeRef.current?.focus({ preventScroll: true });
    else {
      body.scrollTop = view.scrollTop;
      if (view.choice) {
        body
          .querySelector<HTMLElement>(`[data-layout-choice="${view.choice}"]`)
          ?.focus({ preventScroll: true });
      }
    }
    return () => {
      const focused = body.querySelector<HTMLElement>("[data-layout-choice]:focus");
      settingsViewRef.current = {
        scrollTop: body.scrollTop,
        choice: focused?.dataset.layoutChoice,
      };
    };
  }, [settingsViewRef]);
  const height = preferences.maximizeAll ? "viewport" : (focusedRowHeight ?? preferences.rowHeight);
  const capped =
    !strip && preferences.maxRowHeight > 0 && maxRowHeight === preferences.maxRowHeight;
  return (
    <aside
      id={id}
      className="spatial-settings"
      aria-label="Workspace settings"
      onKeyDown={(event) => {
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        event.stopPropagation();
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing)
          return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className="spatial-settings-header">
        <h2>Workspace settings</h2>
        <Button
          ref={closeRef}
          size="icon-sm"
          variant="ghost-muted"
          aria-label="Close"
          onClick={onClose}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="m3.5 3.5 9 9m0-9-9 9" />
          </svg>
        </Button>
      </header>
      <div ref={bodyRef} className="spatial-settings-body">
        <section className="spatial-settings-layout">
          <LayoutChoices
            gridMode={gridMode}
            strip={strip}
            onToggleStrip={onToggleStrip}
            groupMode={groupMode}
            onGridModeChange={onGridModeChange}
          />
          {showHints && (
            <small>
              Each grid remembers its layout. Freeform and Strip leave groups unchanged.
            </small>
          )}
          <PaneAlignment alignment={alignment} />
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
            {strip ? (
              <small className="text-right">No height limit</small>
            ) : (
              <MaxSizeControl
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
              ariaLabel="Maximum column width in pixels"
              minimum={MIN_COLUMN_WIDTH}
              size={preferences.maxColumnWidth}
              onChange={(maxColumnWidth) => update({ maxColumnWidth })}
            />
          </div>
          <small className="spatial-size-hint">
            {showHints
              ? "Max caps the pane size on large screens. Enter 0 for no limit."
              : "0 = no limit"}
          </small>
        </section>
        <WorkspaceOptions
          preferences={preferences}
          onPreferencesChange={update}
          showHints={showHints}
          onShortcuts={onShortcuts}
        />
      </div>
      <footer className="spatial-settings-footer">
        <Button
          size="sm"
          variant="ghost-muted"
          aria-label="Option hints"
          aria-pressed={showHints}
          onClick={() => setShowHints(!showHints)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          >
            <circle cx="8" cy="8" r="6.25" />
            <path d="M8 7.5v3.5M8 5h.01" />
          </svg>
          Hints
        </Button>
        <span role="status">Changes apply live.</span>
      </footer>
    </aside>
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
  ariaLabel,
  minimum,
  size,
  onChange,
}: {
  ariaLabel: string;
  minimum: number;
  size: number;
  onChange: (size: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const belowMinimum = Number(draft) > 0 && Number(draft) < minimum;
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = Number(draft);
    if (!Number.isFinite(next) || next < 0) return;
    const rounded = Math.round(next);
    onChange(rounded === 0 ? 0 : Math.max(minimum, rounded));
  };
  return (
    <label
      className="spatial-workspace-controls__field"
      title={`Set a maximum of ${minimum} px or more. Enter 0 for no limit.`}
    >
      <span>
        {belowMinimum ? (
          <small role="status">
            Min
            <br />
            {minimum}
          </small>
        ) : (
          "Max"
        )}
      </span>
      <Input
        nativeInput
        size="sm"
        type="text"
        inputMode="numeric"
        className="w-16 text-xs"
        aria-label={ariaLabel}
        aria-description={`Minimum ${minimum} pixels. Enter 0 for no limit.`}
        value={draft ?? String(size)}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (/^\d*$/.test(value)) setDraft(value);
        }}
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
      <span aria-hidden="true">{Number(draft ?? size) === 0 ? "" : "px"}</span>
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
