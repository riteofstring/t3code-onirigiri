import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@t3tools/web/src/components/ui/button";
import { Input } from "@t3tools/web/src/components/ui/input";
import { Option, WorkspaceOptions } from "./WorkspaceOptions";
import { isGroupGrid } from "./workspaceLayout";
import { Toggle, ToggleGroup } from "@t3tools/web/src/components/ui/toggle-group";

import {
  AUTO_CENTER_WIDTH,
  defaultFlyout,
  flyoutLabels,
  fitCounts,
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
  navigationInFlyout: boolean;
  focusedRowHeight: number | null;
  maxRowHeight: number | null;
  maxColumnWidth: number | null;
  onPreferencesChange: (change: Partial<WorkspacePreferences>) => void;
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
  return (
    <>
      <div className="spatial-layout-choices">
        <ToggleGroup
          variant="default"
          aria-label="View"
          value={[strip ? "strip" : "2d"]}
          onValueChange={([value]) => {
            if (value && (value === "strip") !== strip) onToggleStrip();
          }}
        >
          <Toggle
            value="strip"
            data-layout-choice="strip"
            aria-label="Strip"
            aria-description="One horizontal row"
          >
            <svg aria-hidden="true" viewBox="0 0 60 32" fill="currentColor">
              {[1, 21, 41].map((x) => (
                <rect key={x} x={x} y="3" width="18" height="26" rx="3" />
              ))}
            </svg>
            Strip
          </Toggle>
          <Toggle
            value="2d"
            data-layout-choice="2d"
            aria-label="2D"
            aria-description="Rows and columns"
          >
            <svg aria-hidden="true" viewBox="0 0 60 32" fill="currentColor">
              {[1, 31].map((x) => (
                <g key={x}>
                  <rect x={x} y="1" width="27" height="13" rx="3" />
                  <rect x={x} y="18" width="27" height="13" rx="3" />
                </g>
              ))}
            </svg>
            2D
          </Toggle>
        </ToggleGroup>
      </div>
      <div className="spatial-settings-row">
        <span>Organize by</span>
        <ToggleGroup
          aria-label="Organize by"
          value={[grouped ? "groups" : "freeform"]}
          onValueChange={([value]) => {
            if (value === "groups") onGridModeChange(groupMode);
            if (value === "freeform") onGridModeChange(value);
          }}
        >
          <Toggle value="freeform" data-layout-choice="freeform">
            Freeform
          </Toggle>
          <Toggle value="groups" data-layout-choice="groups" aria-label="Sidebar groups">
            Groups
          </Toggle>
        </ToggleGroup>
      </div>
      <small role="status">
        {grouped
          ? strip
            ? "Freeform lets you reorder the strip."
            : `Moving between ${gridMode === "group-columns" ? "columns" : "rows"} updates sidebar groups. Working folders stay the same.`
          : strip
            ? "Reordering leaves sidebar groups unchanged."
            : "Moves leave sidebar groups unchanged."}
      </small>
      <small>Freeform and Groups each remember their layout.</small>
      {grouped && !strip && (
        <div className="spatial-settings-row">
          <span>Direction</span>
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

function FocusCamera({
  alignment,
  fitting,
}: Pick<WorkspaceSettings, "alignment"> & { fitting: boolean }) {
  const { focusCamera, focusPlacement, changeCamera, changePlacement } = alignment;
  const nearest = focusPlacement === "nearest";
  return (
    <>
      <div className="spatial-settings-row">
        <span>Move camera</span>
        <ToggleGroup
          aria-label="Move camera"
          value={[focusCamera]}
          onValueChange={([value]) => {
            if (value === "always" || value === "if-needed") changeCamera(value);
          }}
        >
          <Toggle value="always">Always</Toggle>
          <Toggle value="if-needed">If needed</Toggle>
        </ToggleGroup>
      </div>
      <small>
        {focusCamera === "always"
          ? "Follow focus whenever you select another pane."
          : "Move only when a pane is clipped or off screen."}
      </small>
      <div className="spatial-settings-row">
        <span>Position</span>
        <ToggleGroup
          aria-label="Focus position"
          value={[focusPlacement]}
          onValueChange={([value]) => {
            if (value === "nearest" || value === "anchor") changePlacement(value);
          }}
        >
          <Toggle value="anchor">Aligned</Toggle>
          <Toggle value="nearest">Nearest edge</Toggle>
        </ToggleGroup>
      </div>
      <small>
        {!nearest
          ? fitting
            ? "Fit to window aligns panes at the top left."
            : "Use the chosen alignment when the camera moves."
          : focusCamera === "always"
            ? "Snap even fully visible panes to the nearest edge as focus moves."
            : "Move just far enough to reveal the focused pane."}
      </small>
      {!nearest && !fitting && <PaneAlignment alignment={alignment} />}
    </>
  );
}

function PaneAlignment({ alignment }: Pick<WorkspaceSettings, "alignment">) {
  const { automatic, focusAnchor, changeMode } = alignment;
  const position = focusAnchor === "start" ? "Left" : "Center";
  return (
    <div className="spatial-settings-row spatial-alignment">
      <span>Alignment</span>
      <small>
        {automatic && <span className="spatial-alignment-result">Currently {position}. </span>}Auto
        centers in workspaces {AUTO_CENTER_WIDTH} px or wider.
      </small>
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

function Choice({
  label,
  choices,
  second,
  onChange,
}: {
  label: string;
  choices: readonly [string, string];
  second: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="spatial-settings-row">
      <span>{label}</span>
      <ToggleGroup
        aria-label={label}
        value={[second ? choices[1] : choices[0]]}
        onValueChange={([value]) => {
          if (value) onChange(value === choices[1]);
        }}
      >
        {choices.map((choice) => (
          <Toggle key={choice} value={choice}>
            {choice}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

export function WorkspaceSettingsPane({
  alignment,
  preferences,
  navigationInFlyout,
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
  const [editingFlyout, setEditingFlyout] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const flyout = preferences.flyout ?? defaultFlyout;
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const view = settingsViewRef.current;
    if (!view) closeRef.current?.focus({ preventScroll: true });
    else {
      body.scrollTop = view.scrollTop;
      const choice =
        view.choice && body.querySelector<HTMLElement>(`[data-layout-choice="${view.choice}"]`);
      (choice || closeRef.current)?.focus({ preventScroll: true });
    }
    return () => {
      const focused = body.querySelector<HTMLElement>("[data-layout-choice]:focus");
      settingsViewRef.current = {
        scrollTop: body.scrollTop,
        choice: focused?.dataset.layoutChoice,
      };
    };
  }, [settingsViewRef]);
  useLayoutEffect(() => {
    if (editingFlyout) editRef.current?.closest("section")?.scrollIntoView?.({ block: "nearest" });
  }, [editingFlyout]);
  const height = focusedRowHeight ?? preferences.rowHeight;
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
        if (editingFlyout) {
          setEditingFlyout(false);
          editRef.current?.focus();
        } else onClose();
      }}
    >
      <header className="spatial-settings-header">
        <h2>Workspace settings</h2>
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
      <div ref={bodyRef} className="spatial-settings-body" data-hints={showHints}>
        <section className="spatial-settings-layout">
          <h3>Layout</h3>
          <LayoutChoices
            gridMode={gridMode}
            strip={strip}
            onToggleStrip={onToggleStrip}
            groupMode={groupMode}
            onGridModeChange={onGridModeChange}
          />
        </section>
        <section className="spatial-settings-sizes" aria-label="Pane size">
          <div className="spatial-settings-layout">
            <div className="spatial-settings-row spatial-size-mode">
              <h3>Pane size</h3>
              <ToggleGroup
                aria-label="Pane size mode"
                value={[
                  preferences.maximizeAll ? "full" : preferences.fitWindow ? "fit" : "manual",
                ]}
                onValueChange={([value]) => {
                  if (value === "full") update({ maximizeAll: true });
                  else if (value) update({ fitWindow: value === "fit", maximizeAll: false });
                }}
              >
                <Toggle value="manual">Manual</Toggle>
                <Toggle value="fit">Fit to window</Toggle>
                <Toggle value="full" aria-label="Full screen panes">
                  Full screen
                </Toggle>
              </ToggleGroup>
            </div>
            {!preferences.maximizeAll && preferences.fitWindow && (
              <>
                {(["fitAcross", "fitDown"] as const).map((key) => {
                  const label = key === "fitAcross" ? "Panes across" : "Rows down";
                  if (strip && key === "fitDown") return null;
                  return (
                    <div className="spatial-settings-row" key={key}>
                      <span>{label}</span>
                      <ToggleGroup
                        aria-label={label}
                        value={[String(preferences[key])]}
                        onValueChange={([value]) => {
                          const count = fitCounts.find((n) => String(n) === value);
                          if (count) update({ [key]: count, maximizeAll: false });
                        }}
                      >
                        {fitCounts.map((n) => (
                          <Toggle key={n} value={String(n)}>
                            {n}
                          </Toggle>
                        ))}
                      </ToggleGroup>
                    </div>
                  );
                })}
                <small>
                  {strip
                    ? "Strip uses one row. Your 2D row count is saved."
                    : "Panes resize with the window. Splits share a cell."}
                </small>
              </>
            )}
          </div>
          {!preferences.maximizeAll && !preferences.fitWindow && (
            <>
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
              {showHints && (
                <small className="spatial-size-hint">
                  Max caps the pane size on large screens. Enter 0 for no limit.
                </small>
              )}
            </>
          )}
        </section>
        {!preferences.maximizeAll && (
          <section className="spatial-settings-layout">
            <h3>Focus</h3>
            <FocusCamera alignment={alignment} fitting={preferences.fitWindow} />
          </section>
        )}
        <section className="spatial-settings-layout">
          <h3>Overview</h3>
          <div className="spatial-settings-row">
            <span>Zoom</span>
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
          <div className="spatial-options" data-hints={showHints}>
            <Option
              label="Chat statuses"
              hint="Center of each chat"
              detail="Show the status of each chat in overview."
              active={preferences.overviewStatuses}
              onChange={(overviewStatuses) => update({ overviewStatuses })}
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M8 4v4l3 2" />
            </Option>
            <Option
              label="Minimap"
              hint="In overview"
              detail="Show the minimap in overview."
              active={preferences.overviewMinimap}
              onChange={(overviewMinimap) => update({ overviewMinimap })}
            >
              <rect x="2" y="2" width="12" height="12" rx="2" />
              <rect x="7" y="7" width="5" height="5" rx="1" />
            </Option>
          </div>
        </section>
        <section className="spatial-settings-layout">
          <h3>Options</h3>
          <Choice
            label="Maximize button"
            choices={["All panes", "One pane"]}
            second={preferences.maximizeOnePane}
            onChange={(maximizeOnePane) => update({ maximizeOnePane })}
          />
          <Choice
            label="Terminal"
            choices={["Beside", "Below"]}
            second={preferences.terminalBelow}
            onChange={(terminalBelow) => update({ terminalBelow })}
          />
          <Choice
            label="Keep loaded"
            choices={["Nearby", "8 recent"]}
            second={preferences.keepRecentChats}
            onChange={(keepRecentChats) => update({ keepRecentChats })}
          />
          <WorkspaceOptions
            preferences={preferences}
            onPreferencesChange={update}
            showHints={showHints}
            onShortcuts={onShortcuts}
          />
        </section>
        <section className="spatial-settings-layout">
          <div className="flex items-center justify-between">
            <h3>Flyout</h3>
            <Button
              ref={editRef}
              size="sm"
              variant="outline"
              aria-expanded={editingFlyout}
              aria-label={editingFlyout ? "Done editing flyout" : "Edit flyout"}
              onClick={() => setEditingFlyout(!editingFlyout)}
            >
              {editingFlyout ? "Done" : "Edit"}
            </Button>
          </div>
          {editingFlyout && (
            <fieldset className="spatial-flyout-items" aria-label="Flyout buttons">
              {Object.entries(flyoutLabels).map(([key, label]) => {
                const item = key as keyof typeof flyoutLabels;
                if (!navigationInFlyout && (item === "overview" || item === "directions"))
                  return null;
                return (
                  <label key={item}>
                    <input
                      type="checkbox"
                      checked={flyout.includes(item)}
                      onChange={(event) =>
                        update({
                          flyout: event.target.checked
                            ? [...flyout, item]
                            : flyout.filter((value) => value !== item),
                        })
                      }
                    />
                    {label}
                  </label>
                );
              })}
              <small>Leave all unchecked for a single Settings button.</small>
            </fieldset>
          )}
        </section>
      </div>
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
  const progress = max === min ? 0 : ((value - min) / (max - min)) * 100;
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
        {value === max && !capped ? "Fit height" : `${value} px`}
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
    max === MIN_COLUMN_WIDTH ? 0 : ((value - MIN_COLUMN_WIDTH) / (max - MIN_COLUMN_WIDTH)) * 100;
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
        {`${value} px`}
      </span>
    </label>
  );
}
