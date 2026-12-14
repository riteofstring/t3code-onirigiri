import type { OnirigiriShortcutBindings } from "@riteofstring/onirigiri";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { defaultFlyout } from "./useWorkspacePreferences";
import { WorkspaceSettingsPane, type WorkspaceSettings } from "./WorkspaceSettingsPane";
import { WorkspaceTooltipButton as Button } from "./WorkspaceTooltips";
import { WorkspaceShortcutsDialog, workspaceShortcutList } from "./WorkspaceShortcutsDialog";

export function WorkspaceToolbar({
  overview,
  controlsRef,
  shortcuts,
  ...settings
}: WorkspaceSettings & {
  overview: boolean;
  controlsRef: (element: HTMLDivElement | null) => void;
  shortcuts: OnirigiriShortcutBindings;
}) {
  const {
    preferences,
    onPreferencesChange,
    strip,
    onToggleStrip,
    advancedOpen,
    onAdvancedOpenChange,
  } = settings;
  const flyout = preferences.flyout ?? defaultFlyout;
  const navigation =
    settings.navigationInFlyout && (flyout.includes("overview") || flyout.includes("directions"));
  const hasFlyout =
    navigation || flyout.some((item) => item !== "overview" && item !== "directions");
  const minimapKey = overview ? "overviewMinimap" : "showMinimap";
  const [open, setOpen] = useState(false);
  const mouseHoverRef = useRef(false);
  const pointerInsideRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusOnOpenRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const advancedRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const settingsId = useId();
  const shortcutList = workspaceShortcutList(shortcuts);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const cancelClose = useCallback(() => {
    if (closeTimerRef.current === null) return;
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const close = useCallback(() => {
    cancelClose();
    setOpen(false);
  }, [cancelClose]);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      if (pointerInsideRef.current) return;
      const focused = document.activeElement;
      if (focused && containerRef.current?.contains(focused) && focused.matches(":focus-visible"))
        return;
      close();
    }, 600);
  }, [cancelClose, close]);

  useEffect(() => cancelClose, [cancelClose]);

  useLayoutEffect(() => {
    if (open && focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      advancedRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hasFlyout) return;
    const enter = (event: PointerEvent) => {
      cancelClose();
      mouseHoverRef.current = event.pointerType === "mouse";
      pointerInsideRef.current = true;
      if (event.pointerType === "mouse") setOpen(true);
    };
    const contains = (target: EventTarget | null) =>
      target instanceof Node && container.contains(target);
    const leave = (event: PointerEvent) => {
      pointerInsideRef.current = false;
      if (event.pointerType === "mouse") scheduleClose();
    };
    const blur = (event: FocusEvent) => {
      if (pointerInsideRef.current && (mouseHoverRef.current || event.relatedTarget === null))
        return;
      if (closeTimerRef.current === null && !contains(event.relatedTarget)) {
        close();
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open) return;
      event.preventDefault();
      event.stopPropagation();
      triggerRef.current?.focus();
      close();
    };
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !contains(event.target)) {
        close();
      }
    };
    container.addEventListener("pointerenter", enter);
    container.addEventListener("pointerleave", leave);
    container.addEventListener("focusout", blur);
    container.addEventListener("keydown", keyDown);
    if (open) document.addEventListener("pointerdown", dismiss, true);
    return () => {
      container.removeEventListener("pointerenter", enter);
      container.removeEventListener("pointerleave", leave);
      container.removeEventListener("focusout", blur);
      container.removeEventListener("keydown", keyDown);
      document.removeEventListener("pointerdown", dismiss, true);
    };
  }, [cancelClose, close, open, scheduleClose, hasFlyout]);

  function closeSettings() {
    onAdvancedOpenChange(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  const settingsButton = (
    <Button
      ref={hasFlyout ? advancedRef : triggerRef}
      size={hasFlyout ? "icon-xs" : "icon"}
      aria-label={hasFlyout ? "Advanced workspace controls" : "Workspace settings"}
      aria-controls={advancedOpen ? settingsId : undefined}
      aria-expanded={advancedOpen}
      tooltip={advancedOpen ? "Close workspace settings" : "Workspace settings"}
      onClick={() => {
        close();
        if (advancedOpen) {
          closeSettings();
          return;
        }
        onAdvancedOpenChange(true);
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M2 4h12M2 8h12M2 12h12" />
        <path d="M5 2v4M11 6v4M7 10v4" strokeWidth="3" />
      </svg>
    </Button>
  );
  return (
    <>
      <div
        ref={containerRef}
        className="spatial-workspace-controls"
        data-spatial-workspace-controls=""
      >
        <div className="spatial-workspace-controls__surface" data-expanded={open}>
          {hasFlyout ? (
            <>
              <div
                id={panelId}
                className="spatial-workspace-controls__reveal"
                data-expanded={open}
                aria-hidden={!open}
                inert={!open}
              >
                <div className="spatial-workspace-controls__actions">
                  {settingsButton}
                  {flyout.includes("minimap") && (
                    <Button
                      aria-label="Minimap"
                      aria-pressed={preferences[minimapKey]}
                      tooltip={preferences[minimapKey] ? "Hide minimap" : "Show minimap"}
                      onClick={() =>
                        onPreferencesChange({ [minimapKey]: !preferences[minimapKey] })
                      }
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
                        <rect x="8" y="8" width="4.5" height="3.5" rx="0.5" />
                      </svg>
                    </Button>
                  )}
                  {flyout.includes("grid") && (
                    <Button
                      aria-label={preferences.showGrid ? "Hide grid" : "Show grid"}
                      aria-pressed={preferences.showGrid}
                      tooltip={
                        preferences.showGrid
                          ? "Hide the empty pane slots"
                          : "Show the empty pane slots around your panes"
                      }
                      onClick={() => onPreferencesChange({ showGrid: !preferences.showGrid })}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeDasharray="2 1.5"
                      >
                        <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
                        <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
                        <rect x="1.5" y="9" width="5.5" height="5.5" rx="1" />
                        <rect x="9" y="9" width="5.5" height="5.5" rx="1" />
                      </svg>
                    </Button>
                  )}
                  {flyout.includes("layout") && (
                    <Button
                      aria-label={strip ? "Switch to 2D layout" : "Switch to strip layout"}
                      tooltip={
                        strip
                          ? "Show rows and columns with the same organization"
                          : "Show one row with the same organization"
                      }
                      onClick={onToggleStrip}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      >
                        {strip ? (
                          <>
                            <rect x="1.5" y="2" width="7" height="4.5" rx="1" />
                            <rect x="11" y="2" width="3.5" height="4.5" rx="1" />
                            <rect x="1.5" y="9.5" width="3.5" height="4.5" rx="1" />
                            <rect x="7.5" y="9.5" width="7" height="4.5" rx="1" />
                          </>
                        ) : (
                          <>
                            <rect x="1" y="4.5" width="3" height="7" rx="1" />
                            <rect x="6.5" y="4.5" width="3" height="7" rx="1" />
                            <rect x="12" y="4.5" width="3" height="7" rx="1" />
                          </>
                        )}
                      </svg>
                    </Button>
                  )}
                  {flyout.includes("shortcuts") && (
                    <Button
                      aria-label="Show keyboard shortcuts"
                      tooltip="Keyboard shortcuts"
                      aria-haspopup="dialog"
                      onClick={() => {
                        close();
                        triggerRef.current?.focus();
                        setShortcutsOpen(true);
                      }}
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
                    </Button>
                  )}
                  <div
                    ref={controlsRef}
                    hidden={settings.navigationInFlyout && !navigation}
                    data-flyout-overview={flyout.includes("overview")}
                    data-flyout-directions={flyout.includes("directions")}
                  />
                </div>
              </div>
              <Button
                ref={triggerRef}
                size="icon"
                aria-label="Workspace controls"
                aria-controls={panelId}
                aria-expanded={open}
                tooltip="Workspace controls"
                onClick={(event) => {
                  if (event.detail > 0 && mouseHoverRef.current) {
                    setOpen(true);
                    return;
                  }
                  if (open) close();
                  else {
                    focusOnOpenRef.current = event.detail === 0;
                    setOpen(true);
                  }
                }}
              >
                <OnirigiriMark />
              </Button>
            </>
          ) : (
            <>
              {settingsButton}
              {settings.navigationInFlyout && <div ref={controlsRef} hidden />}
            </>
          )}
        </div>
      </div>
      {advancedOpen && (
        <WorkspaceSettingsPane
          {...settings}
          id={settingsId}
          onClose={closeSettings}
          onShortcuts={() => setShortcutsOpen(true)}
        />
      )}
      <WorkspaceShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        shortcuts={shortcutList}
      />
    </>
  );
}

function OnirigiriMark() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9.4 4.5a3 3 0 0 1 5.2 0l6 10.5a3 3 0 0 1-2.6 4.5H6A3 3 0 0 1 3.4 15Z" />
      <path d="M9 19.5v-5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5" />
    </svg>
  );
}
