import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@t3tools/web/src/components/ui/button";
import { Input } from "@t3tools/web/src/components/ui/input";
import { Option, WorkspaceOptions } from "./WorkspaceOptions";
import { WorkspaceTooltipText } from "./WorkspaceTooltips";
import { isGroupGrid } from "./workspaceLayout";
import { Toggle, ToggleGroup } from "@t3tools/web/src/components/ui/toggle-group";
import {
  AUTO_CENTER_WIDTH,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_WORKSPACE_PREFERENCES,
  defaultFlyout,
  flyoutLabels,
  fitCounts,
  formatWorkspacePreferences,
  MIN_COLUMN_WIDTH,
  MIN_FIT_BREAKPOINT,
  MIN_ROW_HEIGHT,
  overviewZoomChoices,
  parseWorkspacePreferences,
  pictureDelayChoices,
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
  stageWidth?: number | null;
  onPreferencesChange: (change: Partial<WorkspacePreferences>) => void;
}

interface ToggleOption {
  value: string;
  label: ReactNode;
  ariaLabel?: string;
  ariaDescription?: string;
  choice?: string;
}

function ToggleRow({
  label,
  ariaLabel = label,
  tooltip,
  value,
  options,
  onChange,
}: {
  label: string;
  ariaLabel?: string;
  tooltip?: string;
  value: string;
  options: readonly ToggleOption[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="spatial-settings-row">
      <span>
        {tooltip ? <WorkspaceTooltipText tooltip={tooltip}>{label}</WorkspaceTooltipText> : label}
      </span>
      <ToggleGroup
        aria-label={ariaLabel}
        value={[value]}
        onValueChange={([next]) => {
          if (next) onChange(next);
        }}
      >
        {options.map((opt) => (
          <Toggle
            key={opt.value}
            value={opt.value}
            data-layout-choice={opt.choice}
            aria-label={opt.ariaLabel}
            aria-description={opt.ariaDescription}
          >
            {opt.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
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
      <ToggleRow
        label="Organize by"
        value={grouped ? "groups" : "freeform"}
        onChange={(value) => {
          if (value === "groups") onGridModeChange(groupMode);
          if (value === "freeform") onGridModeChange(value);
        }}
        options={[
          { value: "freeform", label: "Freeform", choice: "freeform" },
          { value: "groups", label: "Groups", choice: "groups", ariaLabel: "Sidebar groups" },
        ]}
      />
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
        <ToggleRow
          label="Direction"
          ariaLabel="Group direction"
          value={gridMode}
          onChange={(value) => {
            if (value === "group-rows" || value === "group-columns") onGridModeChange(value);
          }}
          options={[
            {
              value: "group-rows",
              choice: "group-rows",
              label: (
                <>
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
                </>
              ),
            },
            {
              value: "group-columns",
              choice: "group-columns",
              label: (
                <>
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
                </>
              ),
            },
          ]}
        />
      )}
    </>
  );
}

function FocusCamera({ alignment, strip }: Pick<WorkspaceSettings, "alignment" | "strip">) {
  const {
    focusCameraX,
    focusCameraY,
    focusPlacement,
    changeCameraX,
    changeCameraY,
    changePlacement,
    automatic,
    focusAnchor,
    changeMode,
  } = alignment;
  const anyAlways = focusCameraX === "always" || (!strip && focusCameraY === "always");
  const nearest = focusPlacement === "nearest";
  const position = focusAnchor === "start" ? "Left" : "Center";
  return (
    <>
      <ToggleRow
        label={strip ? "Move camera" : "Move camera X"}
        ariaLabel="Move camera X"
        tooltip={
          focusCameraX === "always"
            ? "Follow focus horizontally whenever you select another pane."
            : "Move horizontally just far enough to reveal a clipped or off-screen pane."
        }
        value={focusCameraX}
        onChange={(v) => {
          if (v === "always" || v === "if-needed") changeCameraX(v);
        }}
        options={[
          { value: "always", label: "Always" },
          { value: "if-needed", label: "If needed" },
        ]}
      />
      {!strip && (
        <ToggleRow
          label="Move camera Y"
          ariaLabel="Move camera Y"
          tooltip={
            focusCameraY === "always"
              ? "Follow focus vertically whenever you move to another row."
              : "Move vertically just far enough to reveal a clipped or off-screen row."
          }
          value={focusCameraY}
          onChange={(v) => {
            if (v === "always" || v === "if-needed") changeCameraY(v);
          }}
          options={[
            { value: "always", label: "Always" },
            { value: "if-needed", label: "If needed" },
          ]}
        />
      )}
      {anyAlways && (
        <ToggleRow
          label="Position"
          ariaLabel="Focus position"
          tooltip={
            nearest
              ? "Snap even fully visible panes to the nearest edge as focus moves."
              : "Use the chosen alignment when the camera moves."
          }
          value={focusPlacement}
          onChange={(v) => {
            if (v === "nearest" || v === "anchor") changePlacement(v);
          }}
          options={[
            { value: "anchor", label: "Aligned" },
            { value: "nearest", label: "Nearest edge" },
          ]}
        />
      )}
      {anyAlways && !nearest && (
        <div className="spatial-settings-row spatial-alignment">
          <span>Alignment</span>
          <small>
            {automatic && <span className="spatial-alignment-result">Currently {position}. </span>}
            Auto centers in workspaces {AUTO_CENTER_WIDTH} px or wider.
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
      )}
    </>
  );
}

export function WorkspaceSettingsPane({
  alignment,
  preferences,
  navigationInFlyout,
  focusedRowHeight,
  maxRowHeight,
  maxColumnWidth,
  stageWidth,
  onPreferencesChange: update,
  groupMode,
  gridMode,
  strip,
  onToggleStrip,
  onGridModeChange,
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
  const [editingJson, setEditingJson] = useState(false);
  const [jsonDraft, setJsonDraft] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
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
  const rowMax = maxRowHeight ?? MIN_ROW_HEIGHT;
  const rowMin = Math.min(MIN_ROW_HEIGHT, rowMax);
  const rowValue = Math.max(rowMin, Math.min(rowMax, height === "viewport" ? rowMax : height));
  const colMax = Math.max(MIN_COLUMN_WIDTH, maxColumnWidth ?? MIN_COLUMN_WIDTH);
  const colValue = Math.max(MIN_COLUMN_WIDTH, Math.min(colMax, preferences.columnWidth));

  return (
    <aside
      id={id}
      className="spatial-settings"
      aria-label="Workspace settings"
      onKeyDown={(event) => {
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing)
          return;
        event.preventDefault();
        event.stopPropagation();
        if (editingFlyout) {
          setEditingFlyout(false);
          editRef.current?.focus();
        } else onClose();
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
          <h3>Layout</h3>
          <LayoutChoices
            gridMode={gridMode}
            strip={strip}
            onToggleStrip={onToggleStrip}
            groupMode={groupMode}
            onGridModeChange={onGridModeChange}
          />
          {gridMode !== "freeform" && (
            <ToggleRow
              label="Group colors"
              ariaLabel="Group colors"
              tooltip="Tint group rows and columns using their sidebar group colors."
              value={preferences.groupColors ? "on" : "off"}
              onChange={(value) => update({ groupColors: value === "on" })}
              options={[
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
            />
          )}
          <ToggleRow
            label="Ripple delete"
            ariaLabel="Ripple delete"
            tooltip="When closing a pane, shift panes to its right on that row left to fill the empty cell."
            value={preferences.rippleDelete ? "on" : "off"}
            onChange={(value) => update({ rippleDelete: value === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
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
                  if (strip && key === "fitDown") return null;
                  const label = key === "fitAcross" ? "Panes across" : "Rows down";
                  return (
                    <ToggleRow
                      key={key}
                      label={label}
                      value={String(preferences[key])}
                      onChange={(value) => {
                        const count = fitCounts.find((n) => String(n) === value);
                        if (count) update({ [key]: count, maximizeAll: false });
                      }}
                      options={fitCounts.map((n) => ({ value: String(n), label: n }))}
                    />
                  );
                })}
              </>
            )}
            <div className="spatial-settings-row">
              <MaxSizeControl
                ariaLabel="Use Manual sizes below width in pixels"
                label="Use Manual below"
                minimum={MIN_FIT_BREAKPOINT}
                size={preferences.fitBreakpoint}
                onChange={(fitBreakpoint) => update({ fitBreakpoint })}
              />
            </div>
            <small>
              {!preferences.fitWindow || preferences.maximizeAll
                ? preferences.fitBreakpoint === 0
                  ? `Applies in Fit to window mode (0 = always fit${stageWidth ? `, window is ${Math.round(stageWidth)} px` : ""}).`
                  : `In Fit to window mode, uses Manual below ${preferences.fitBreakpoint} px${stageWidth ? ` (window is ${Math.round(stageWidth)} px)` : ""}.`
                : preferences.fitBreakpoint === 0
                  ? `Always fits to window (0 = no fallback${stageWidth ? `, window is ${Math.round(stageWidth)} px` : ""}).`
                  : stageWidth !== null && stageWidth !== undefined
                    ? stageWidth < preferences.fitBreakpoint
                      ? `Window is ${Math.round(stageWidth)} px: using Manual sizes below ${preferences.fitBreakpoint} px.`
                      : `Window is ${Math.round(stageWidth)} px: fitting to window at ${preferences.fitBreakpoint} px and up.`
                    : `Uses Manual below ${preferences.fitBreakpoint} px; fits at ${preferences.fitBreakpoint} px and up.`}
            </small>
          </div>
          {!preferences.maximizeAll &&
            (!preferences.fitWindow || preferences.fitBreakpoint > 0) && (
              <>
                <div className="spatial-settings-row">
                  <SizeSlider
                    label="Row height"
                    title="Shows the focused row. Changing it sets every row. Double-click to reset."
                    ariaLabel="Row height in pixels"
                    ariaDescription="Applies to all rows and leaves full screen panes. The maximum follows the view height."
                    ariaValueText={
                      rowValue === rowMax && !capped ? "Full view height" : `${rowValue} pixels`
                    }
                    displayValue={rowValue === rowMax && !capped ? "Fit height" : `${rowValue} px`}
                    min={rowMin}
                    max={rowMax}
                    value={rowValue}
                    disabled={maxRowHeight === null || rowMin === rowMax}
                    onChange={(next) =>
                      update({ rowHeight: next === rowMax ? "viewport" : next, maximizeAll: false })
                    }
                    onReset={() => update({ rowHeight: "viewport", maximizeAll: false })}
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
                  <SizeSlider
                    label="Column width"
                    title="Sets the width of every column. Double-click to reset."
                    ariaLabel="Column width in pixels"
                    ariaDescription="Applies to all columns and leaves full screen panes. The maximum is half the view width."
                    ariaValueText={`${colValue} pixels`}
                    displayValue={`${colValue} px`}
                    min={MIN_COLUMN_WIDTH}
                    max={colMax}
                    value={colValue}
                    disabled={maxColumnWidth === null || colMax === MIN_COLUMN_WIDTH}
                    onChange={(columnWidth) => update({ columnWidth, maximizeAll: false })}
                    onReset={() =>
                      update({ columnWidth: DEFAULT_COLUMN_WIDTH, maximizeAll: false })
                    }
                  />
                  <MaxSizeControl
                    ariaLabel="Maximum column width in pixels"
                    minimum={MIN_COLUMN_WIDTH}
                    size={preferences.maxColumnWidth}
                    onChange={(maxColumnWidth) => update({ maxColumnWidth })}
                  />
                </div>
              </>
            )}
        </section>
        <section className="spatial-settings-layout">
          <h3>Focus</h3>
          {!preferences.maximizeAll && <FocusCamera alignment={alignment} strip={strip} />}
          <ToggleRow
            label="Border"
            ariaLabel="Focus border"
            tooltip={
              preferences.focusHighlightStyle === "fade"
                ? "Quickly fade the focus border out and back in at the next pane."
                : "Slide the focus border smoothly to the next pane."
            }
            value={preferences.focusHighlightStyle}
            onChange={(v) => {
              if (v === "glide" || v === "fade") update({ focusHighlightStyle: v });
            }}
            options={[
              { value: "glide", label: "Slide" },
              { value: "fade", label: "Fade" },
            ]}
          />
        </section>
        <section className="spatial-settings-layout">
          <h3>Overview</h3>
          <ToggleRow
            label="Zoom"
            ariaLabel="Overview zoom"
            value={preferences.overviewZoom}
            onChange={(value) => {
              const choice = overviewZoomChoices.find((item) => item.value === value);
              if (choice) update({ overviewZoom: choice.value });
            }}
            options={overviewZoomChoices.map((c) => ({ value: c.value, label: c.label }))}
          />
          <div className="spatial-options">
            <Option
              label="Chat statuses"
              detail="Show the status of each chat in overview."
              active={preferences.overviewStatuses}
              onChange={(overviewStatuses) => update({ overviewStatuses })}
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M8 4v4l3 2" />
            </Option>
            <Option
              label="Minimap"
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
          {(
            [
              ["Maximize button", "All panes", "One pane", "maximizeOnePane"],
              ["Terminal", "Beside", "Below", "terminalBelow"],
              ["Keep loaded", "Nearby", "8 recent", "keepRecentChats"],
            ] as const
          ).map(([label, first, second, key]) => (
            <ToggleRow
              key={key}
              label={label}
              value={preferences[key] ? second : first}
              onChange={(v) => update({ [key]: v === second })}
              options={[
                { value: first, label: first },
                { value: second, label: second },
              ]}
            />
          ))}
          <ToggleRow
            label="Picture delay"
            ariaLabel="Background picture delay"
            tooltip="How long to wait after stopping before taking background and overview pictures."
            value={
              pictureDelayChoices.some((choice) => choice.value === preferences.pictureDelayMs)
                ? String(preferences.pictureDelayMs)
                : "custom"
            }
            onChange={(value) => {
              const choice = pictureDelayChoices.find((item) => String(item.value) === value);
              if (choice) update({ pictureDelayMs: choice.value });
            }}
            options={pictureDelayChoices.map((c) => ({ value: String(c.value), label: c.label }))}
          />
          <ToggleRow
            label="Load neighbours"
            ariaLabel="Neighbour pane loading"
            tooltip="After chat waits for the focused chat to finish loading first. After input starts neighbour panes as soon as the focused input box is ready."
            value={preferences.neighbourLoadMode}
            onChange={(value) => {
              if (value === "after-chat" || value === "after-composer")
                update({ neighbourLoadMode: value });
            }}
            options={[
              { value: "after-chat", label: "After chat" },
              { value: "after-composer", label: "After input" },
            ]}
          />
          <WorkspaceOptions
            preferences={preferences}
            onPreferencesChange={update}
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
        <section className="spatial-settings-layout">
          <div className="spatial-settings-row">
            <h3>Config JSON</h3>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                if (!editingJson) {
                  setJsonDraft(formatWorkspacePreferences(preferences));
                  setJsonError(null);
                }
                setEditingJson((value) => !value);
              }}
            >
              {editingJson ? "Hide JSON" : "Edit JSON"}
            </Button>
          </div>
          {editingJson && (
            <>
              <textarea
                aria-label="Workspace settings JSON"
                className="min-h-44 w-full rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground"
                spellCheck={false}
                value={jsonDraft}
                onChange={(event) => {
                  setJsonDraft(event.currentTarget.value);
                  setJsonError(null);
                }}
              />
              {jsonError && (
                <small role="alert" className="text-destructive">
                  {jsonError}
                </small>
              )}
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="default"
                  onClick={() => {
                    const parsed = parseWorkspacePreferences(jsonDraft);
                    if (!parsed) {
                      setJsonError("Enter a valid JSON object.");
                      return;
                    }
                    update(parsed);
                    setJsonDraft(formatWorkspacePreferences(parsed));
                    setJsonError(null);
                  }}
                >
                  Apply JSON
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    update(DEFAULT_WORKSPACE_PREFERENCES);
                    setJsonDraft(formatWorkspacePreferences(DEFAULT_WORKSPACE_PREFERENCES));
                    setJsonError(null);
                  }}
                >
                  Reset defaults
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}

function SizeSlider({
  label,
  title,
  ariaLabel,
  ariaDescription,
  ariaValueText,
  displayValue,
  min,
  max,
  value,
  disabled,
  onChange,
  onReset,
}: {
  label: string;
  title: string;
  ariaLabel: string;
  ariaDescription: string;
  ariaValueText: string;
  displayValue: string;
  min: number;
  max: number;
  value: number;
  disabled: boolean;
  onChange: (next: number) => void;
  onReset: () => void;
}) {
  const progress = max === min ? 0 : ((value - min) / (max - min)) * 100;
  return (
    <label className="spatial-workspace-controls__field" title={title}>
      <span>{label}</span>
      <span className="spatial-workspace-controls__height">
        <input
          className="settings-slider w-full"
          type="range"
          min={min}
          max={max}
          step={1}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-description={ariaDescription}
          aria-valuetext={ariaValueText}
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
          onDoubleClick={onReset}
        />
      </span>
      <span className="spatial-workspace-controls__height-value" aria-hidden="true">
        {displayValue}
      </span>
    </label>
  );
}

function MaxSizeControl({
  ariaLabel,
  label = "Max",
  minimum,
  size,
  onChange,
}: {
  ariaLabel: string;
  label?: string;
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
          label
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
