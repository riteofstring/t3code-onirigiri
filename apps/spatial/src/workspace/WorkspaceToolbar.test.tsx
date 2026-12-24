// @vitest-environment jsdom
import { act, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { WorkspaceToolbar } from "./WorkspaceToolbar";
import { WorkspaceTooltips } from "./WorkspaceTooltips";
import {
  useFocusAnchorPreference,
  useLayoutModePreference,
  useWorkspacePreferences,
} from "./useWorkspacePreferences";

let host: HTMLDivElement;
let root: Root;

function Workspace({
  overview = false,
  threadGroupsEnabled = false,
}: {
  overview?: boolean;
  threadGroupsEnabled?: boolean;
}) {
  const [preferences, update] = useWorkspacePreferences();
  const [maximum, setMaximum] = useState(880);
  const layout = useLayoutModePreference(threadGroupsEnabled);
  const alignment = useFocusAnchorPreference(1280);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  return (
    <WorkspaceTooltips>
      <WorkspaceToolbar
        overview={overview}
        key={layout.layoutMode}
        {...layout}
        alignment={alignment}
        navigationInFlyout={!preferences.navigationBar}
        controlsRef={setControls}
        shortcuts={{}}
        preferences={preferences}
        focusedRowHeight={null}
        maxRowHeight={maximum}
        maxColumnWidth={900}
        onPreferencesChange={update}
      />
      {controls && createPortal(<button>Overview</button>, controls)}
      <output>{JSON.stringify(preferences)}</output>
      <span data-layout-mode={layout.layoutMode} />
      <button>Outside</button>
      <button onClick={() => setMaximum(640)}>Shorter view</button>
      <button onClick={() => setMaximum(1000)}>Taller view</button>
      <button onClick={() => setMaximum(60)}>Tiny view</button>
      <textarea aria-label="Terminal input" />
    </WorkspaceTooltips>
  );
}

function button(label: string) {
  const result = [...document.querySelectorAll<HTMLElement>("button")].find(
    (element) => (element.getAttribute("aria-label") ?? element.textContent) === label,
  );
  if (!result) throw new Error(`Missing button: ${label}`);
  return result;
}

function settings() {
  return JSON.parse(host.querySelector("output")!.textContent!);
}

function control(label: string) {
  return document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
}

function rowHeight() {
  return document.querySelector<HTMLInputElement>('input[aria-label="Row height in pixels"]')!;
}

async function click(label: string) {
  await act(() => {
    const target = button(label);
    target.focus();
    target.click();
  });
}

async function typeHeight(value: string) {
  const input = control("Row height in pixels");
  await act(() => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function key(target: HTMLElement, value: string) {
  const event = new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
  await act(() => target.dispatchEvent(event));
  return event;
}

async function pointer(type: "pointerenter" | "pointerleave", pointerType = "mouse") {
  await act(() => {
    const event = new Event(type);
    Object.defineProperty(event, "pointerType", { value: pointerType });
    host.querySelector("[data-spatial-workspace-controls]")!.dispatchEvent(event);
  });
}

const TEST_FLYOUT = ["minimap", "grid", "layout", "overview", "directions"] as const;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    JSON.stringify({ flyout: TEST_FLYOUT }),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("sets a maximum column width that stays at least the minimum and turns off at 0", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  const maximum = control("Maximum column width in pixels");
  const enter = async (value: string) => {
    await act(() => {
      maximum.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        maximum,
        value,
      );
      maximum.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (value === "100") {
      expect(maximum.closest("label")?.querySelector('[role="status"]')?.textContent).toContain(
        "442",
      );
    }
    await key(maximum, "Enter");
    return settings().maxColumnWidth;
  };
  expect(maximum.value).toBe("1100");
  expect(await enter("900")).toBe(900);
  expect(await enter("3e4")).toBe(900);
  expect(await enter("100")).toBe(442);
  expect(await enter("0")).toBe(0);
  expect(maximum.value).toBe("0");
});

it("remembers overview and row defaults across reloads, with a way back to viewport height", async () => {
  await act(() => root.unmount());
  localStorage.clear();
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings()).toEqual({
    fitWindow: false,
    fitBreakpoint: 0,
    fitAcross: 3,
    fitDown: 2,
    focusHighlightStyle: "glide",
    overviewZoom: "auto",
    rowHeight: "viewport",
    maxRowHeight: 1200,
    columnWidth: 840,
    maxColumnWidth: 1100,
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
  });
  await click("Workspace settings");
  await click("Near");
  expect(button("Near").getAttribute("aria-pressed")).toBe("true");
  await typeHeight("384");
  expect(settings()).toEqual({
    fitWindow: false,
    fitBreakpoint: 0,
    fitAcross: 3,
    fitDown: 2,
    focusHighlightStyle: "glide",
    overviewZoom: "near",
    rowHeight: 384,
    maxRowHeight: 1200,
    columnWidth: 840,
    maxColumnWidth: 1100,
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
  });

  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings()).toEqual({
    fitWindow: false,
    fitBreakpoint: 0,
    fitAcross: 3,
    fitDown: 2,
    focusHighlightStyle: "glide",
    overviewZoom: "near",
    rowHeight: 384,
    maxRowHeight: 1200,
    columnWidth: 840,
    maxColumnWidth: 1100,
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
  });
  await click("Workspace settings");
  await typeHeight("880");
  expect(settings()).toEqual({
    fitWindow: false,
    fitBreakpoint: 0,
    fitAcross: 3,
    fitDown: 2,
    focusHighlightStyle: "glide",
    overviewZoom: "near",
    rowHeight: "viewport",
    maxRowHeight: 1200,
    columnWidth: 840,
    maxColumnWidth: 1100,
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
  });
});

it("applies each slider position as the slider moves", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await typeHeight("300");
  expect(settings().rowHeight).toBe(300);
  await typeHeight("420");
  expect(rowHeight().value).toBe("420");
  expect(settings().rowHeight).toBe(420);
});

it("bounds the slider to the view while preserving fixed heights across resizing", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await typeHeight("720");
  expect(settings().rowHeight).toBe(720);
  await click("Shorter view");
  expect(rowHeight().max).toBe("640");
  expect(rowHeight().value).toBe("640");
  expect(settings().rowHeight).toBe(720);
  await click("Taller view");
  expect(rowHeight().value).toBe("720");
  await typeHeight("1000");
  expect(settings().rowHeight).toBe("viewport");
  await click("Shorter view");
  expect(rowHeight().value).toBe("640");
  await click("Tiny view");
  expect(rowHeight().min).toBe("60");
  expect(rowHeight().max).toBe("60");
  expect(rowHeight().disabled).toBe(true);
});

it("opens a non-modal settings pane and keeps applied values on Escape", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(document.querySelector(".spatial-settings")?.textContent).toContain("Workspace settings");
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector('[aria-modal="true"]')).toBeNull();
  await click("Outside");
  expect(document.activeElement).toBe(button("Outside"));
  await typeHeight("420");
  const bubbled: string[] = [];
  const onBubble = (event: KeyboardEvent) => bubbled.push(event.key);
  window.addEventListener("keydown", onBubble);
  try {
    await act(async () => {
      button("Fade").dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }),
      );
    });
    expect(bubbled).toEqual(["ArrowRight"]);
  } finally {
    window.removeEventListener("keydown", onBubble);
  }
  await key(rowHeight(), "Escape");
  expect(document.activeElement).toBe(button("Workspace controls"));
  expect(button("Advanced workspace controls").getAttribute("aria-expanded")).toBe("false");
  expect(settings().rowHeight).toBe(420);
});

it("handles Escape from portalled controls", async () => {
  await click("Workspace controls");
  await act(() => button("Overview").focus());
  expect((await key(button("Overview"), "Escape")).defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(button("Workspace controls"));
});

it("starts Groups in rows, remembers columns and switches back to Freeform", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  host.querySelector<HTMLElement>(".spatial-settings-body")!.scrollTop = 18;
  await click("Sidebar groups");
  expect(host.querySelector(".spatial-settings-body")?.scrollTop).toBe(18);
  expect(document.activeElement).toBe(button("Sidebar groups"));
  expect(button("Rows").getAttribute("aria-pressed")).toBe("true");
  await click("Columns");
  expect(document.activeElement).toBe(button("Columns"));
  expect(button("2D").getAttribute("aria-pressed")).toBe("true");
  expect(host.querySelector("[data-layout-mode]")?.getAttribute("data-layout-mode")).toBe(
    "group-columns",
  );
  expect(host.querySelector('[aria-label="Projects"]')).toBeNull();
  expect(document.querySelector(".spatial-settings")).not.toBeNull();
  await click("Close");
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("group-columns");
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(button("Columns").getAttribute("aria-pressed")).toBe("true");
  await click("Freeform");
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("freeform");
  expect(document.querySelector('[aria-label="Group direction"]')).toBeNull();
  await click("Sidebar groups");
  expect(button("Columns").getAttribute("aria-pressed")).toBe("true");
  await click("Close");
  await click("Switch to strip layout");
  await click("Switch to 2D layout");
  expect(host.querySelector("[data-layout-mode]")?.getAttribute("data-layout-mode")).toBe(
    "group-columns",
  );
});

it("opens on mouse hover while touch opens by click and outside press dismisses", async () => {
  vi.useFakeTimers();
  await pointer("pointerenter", "touch");
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
  await click("Workspace controls");
  await act(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
  await act(() => button("Outside").focus());
  await pointer("pointerenter");
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("true");
  await pointer("pointerleave");
  await act(() => vi.advanceTimersByTime(600));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
});

it("allows brief mouse detours before hiding the toolbar", async () => {
  vi.useFakeTimers();
  await pointer("pointerenter");
  await pointer("pointerleave");
  await act(() => vi.advanceTimersByTime(400));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("true");
  await pointer("pointerenter");
  await act(() => vi.advanceTimersByTime(600));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("true");
  await pointer("pointerleave");
  await act(() => vi.advanceTimersByTime(600));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
});

it("keeps hovered controls available when a terminal takes focus, including during the grace period", async () => {
  vi.useFakeTimers();
  const terminal = host.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Terminal input"]',
  )!;
  await pointer("pointerenter");
  await act(() => button("Overview").focus());
  await act(() => terminal.focus());
  await act(() => vi.advanceTimersByTime(1000));
  expect(document.activeElement).toBe(terminal);
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("true");
  await act(() => button("Overview").focus());
  await pointer("pointerleave");
  await act(() => terminal.focus());
  await act(() => vi.advanceTimersByTime(400));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("true");
  await act(() => vi.advanceTimersByTime(200));
  expect(button("Workspace controls").getAttribute("aria-expanded")).toBe("false");
});

it("keeps settings usable when storage cannot be written", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("Unavailable");
  });
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await typeHeight("512");
  expect(settings().rowHeight).toBe(512);
});

it("sets a 2D maximum row height that stays at least the minimum, turns off at 0 and hides in strip mode", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  const maximum = control("Maximum row height in pixels");
  const enter = async (value: string) => {
    await act(() => {
      maximum.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        maximum,
        value,
      );
      maximum.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await key(maximum, "Enter");
    return settings().maxRowHeight;
  };
  expect(await enter("800")).toBe(800);
  expect(await enter("100")).toBe(300);
  expect(await enter("0")).toBe(0);
  expect(maximum.value).toBe("0");
  await click("Strip");
  expect(document.querySelector('[aria-label="Maximum row height in pixels"]')).toBeNull();
  await click("2D");
  expect(control("Maximum row height in pixels")).not.toBeNull();
});

it("uses safe defaults for malformed saved preferences", async () => {
  await act(() => root.unmount());
  localStorage.setItem(
    "onirigiri-t3:workspace-preferences",
    '{"overviewZoom":"invalid","rowHeight":-20,"maxRowHeight":-5}',
  );
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings()).toEqual({
    fitWindow: false,
    fitBreakpoint: 0,
    fitAcross: 3,
    fitDown: 2,
    focusHighlightStyle: "glide",
    overviewZoom: "auto",
    rowHeight: "viewport",
    maxRowHeight: 1200,
    columnWidth: 840,
    maxColumnWidth: 1100,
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
  });
});

it("shows the navigation bar by default and toggles it from the hover bar", async () => {
  expect(settings().navigationBar).toBe(true);
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Navigation bar");
  expect(settings().navigationBar).toBe(false);
  expect(button("Navigation bar").getAttribute("aria-pressed")).toBe("false");
  expect(
    JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!).navigationBar,
  ).toBe(false);
  await click("Navigation bar");
  expect(settings().navigationBar).toBe(true);
  expect(button("Navigation bar").getAttribute("aria-pressed")).toBe("true");
});

it("hides the grid by default and toggles it and focus on click from the hover bar", async () => {
  expect(settings().showGrid).toBe(false);
  await click("Workspace controls");
  await click("Show grid");
  expect(settings().showGrid).toBe(true);
  expect(button("Hide grid").getAttribute("aria-pressed")).toBe("true");
  await click("Advanced workspace controls");
  await click("Click to focus");
  expect(settings().focusOnClick).toBe(true);
  expect(button("Click to focus").getAttribute("aria-pressed")).toBe("true");
  expect(JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!)).toMatchObject({
    showGrid: true,
    focusOnClick: true,
  });
  await click("Click to focus");
  await click("Close");
  await click("Workspace controls");
  await click("Hide grid");
  expect(settings()).toMatchObject({ showGrid: false, focusOnClick: false });
});

it("sets every column's width from 442 pixels up to half the view width, and double-click resets both sliders", async () => {
  expect(settings().columnWidth).toBe(840);
  await click("Workspace controls");
  await click("Advanced workspace controls");
  const slider = control("Column width in pixels");
  expect([slider.min, slider.max, slider.value]).toEqual(["442", "900", "840"]);
  await act(() => {
    slider.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, "700");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(settings().columnWidth).toBe(700);
  expect(JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!).columnWidth).toBe(
    700,
  );
  await act(() => slider.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(settings().columnWidth).toBe(840);
  await typeHeight("300");
  expect(settings().rowHeight).toBe(300);
  await act(() => rowHeight().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  expect(settings().rowHeight).toBe("viewport");
});

it("shows the minimap by default and toggles it from an icon button", async () => {
  expect(settings().showMinimap).toBe(true);
  await click("Workspace controls");
  expect(button("Minimap").getAttribute("aria-pressed")).toBe("true");
  await click("Minimap");
  expect(settings().showMinimap).toBe(false);
  expect(button("Minimap").getAttribute("aria-pressed")).toBe("false");
  expect(JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!).showMinimap).toBe(
    false,
  );
  await click("Minimap");
  expect(settings().showMinimap).toBe(true);
});

it("maximizes all panes edge to edge through the preference", async () => {
  await click("Workspace controls");
  expect(host.querySelector('[aria-label="Full screen panes"]')).toBeNull();
  await click("Advanced workspace controls");
  await click("Full screen panes");
  expect(settings().maximizeAll).toBe(true);
  expect(button("Full screen panes").getAttribute("aria-pressed")).toBe("true");
  await click("Manual");
  expect(settings().maximizeAll).toBe(false);
  expect(button("Full screen panes").getAttribute("aria-pressed")).toBe("false");
});

it("keeps Strip on across organization changes and restores the group direction after reload", async () => {
  const open = async () => {
    await click("Workspace controls");
    await click("Advanced workspace controls");
  };
  const mode = () => host.querySelector("[data-layout-mode]")!.getAttribute("data-layout-mode");
  await open();
  await click("Sidebar groups");
  await click("Columns");
  await click("Strip");
  expect(button("Strip").getAttribute("aria-pressed")).toBe("true");
  expect(button("Sidebar groups").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector('[aria-label="Group direction"]')).toBeNull();
  await click("Freeform");
  expect(mode()).toBe("strip");
  expect(button("Strip").getAttribute("aria-pressed")).toBe("true");
  expect(button("Freeform").getAttribute("aria-pressed")).toBe("true");
  await click("2D");
  expect(mode()).toBe("freeform");
  await click("Strip");
  await click("Sidebar groups");
  expect(button("Advanced workspace controls").getAttribute("aria-expanded")).toBe("true");
  expect(mode()).toBe("group-strip");
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(mode()).toBe("group-strip");
  await click("Workspace controls");
  await click("Switch to 2D layout");
  expect(mode()).toBe("group-columns");
  await click("Switch to strip layout");
  expect(mode()).toBe("group-strip");
});

it("returns from Strip to Freeform after reload without losing the linked grid direction", async () => {
  const mode = () => host.querySelector("[data-layout-mode]")!.getAttribute("data-layout-mode");
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Sidebar groups");
  await click("Columns");
  await click("Freeform");
  expect(button("Freeform").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector('[aria-label="Group direction"]')).toBeNull();
  expect(button("Advanced workspace controls").getAttribute("aria-expanded")).toBe("true");
  expect(mode()).toBe("freeform");
  await click("Close");
  await click("Workspace controls");
  await click("Switch to strip layout");
  expect(mode()).toBe("strip");
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  await click("Workspace controls");
  await click("Switch to 2D layout");
  expect(mode()).toBe("freeform");
  await click("Advanced workspace controls");
  await click("Sidebar groups");
  expect(button("Columns").getAttribute("aria-pressed")).toBe("true");
});

it("switches between the strip and 2D layouts", async () => {
  const mode = () => host.querySelector("[data-layout-mode]")!.getAttribute("data-layout-mode");
  expect(mode()).toBe("freeform");
  await click("Workspace controls");
  await click("Switch to strip layout");
  expect(mode()).toBe("strip");
  await click("Switch to 2D layout");
  expect(mode()).toBe("freeform");
});

it("switches pane pictures off for the next load and reloads", async () => {
  const reload = vi.fn();
  vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(button("Pane snapshots").getAttribute("aria-pressed")).toBe("true");
  expect(
    document.getElementById(button("Pane snapshots").getAttribute("aria-describedby")!)
      ?.textContent,
  ).toContain("reloads the app");
  await click("Pane snapshots");
  expect(reload).not.toHaveBeenCalled();
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("reloads the app");
  await click("Cancel");
  expect(localStorage.getItem("onirigiri-t3:pane-pictures")).toBeNull();
  expect(reload).not.toHaveBeenCalled();
  await click("Pane snapshots");
  await click("Reload to apply");
  expect(localStorage.getItem("onirigiri-t3:pane-pictures")).toBe("off");
  expect(reload).toHaveBeenCalledOnce();
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(button("Pane snapshots").getAttribute("aria-pressed")).toBe("false");
});

it("turns tabs, terminals below their chat and recent chats on and off, and remembers them", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  const toggle = click;
  await toggle("Tool tabs");
  await setSegment("Terminal", "Below");
  await toggle("8 recent");
  expect(settings()).toMatchObject({
    toolTabs: false,
    terminalBelow: true,
    keepRecentChats: true,
  });
  expect(JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!)).toMatchObject({
    toolTabs: false,
    terminalBelow: true,
    keepRecentChats: true,
  });
  expect(button("8 recent").getAttribute("aria-pressed")).toBe("true");
});

it("saves whether a pane's maximize button maximizes that pane alone", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(button("All panes").getAttribute("aria-pressed")).toBe("true");
  await click("One pane");
  expect(settings().maximizeOnePane).toBe(true);
  expect(
    JSON.parse(localStorage.getItem("onirigiri-t3:workspace-preferences")!).maximizeOnePane,
  ).toBe(true);
});

it("opens a sidebar rows link over saved Freeform and remembers a later manual change", async () => {
  const mode = () => host.querySelector("[data-layout-mode]")!.getAttribute("data-layout-mode");
  const reload = async () => {
    await act(() => root.unmount());
    root = createRoot(host);
    await act(() => root.render(<Workspace />));
  };
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("freeform");
  window.history.replaceState({ key: "chat" }, "", "/chat?layout=group-rows&view=files#readme");
  await reload();
  expect(mode()).toBe("group-rows");
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("group-rows");
  expect(window.location.search).toBe("?view=files");
  expect(window.location.hash).toBe("#readme");
  expect(window.history.state).toEqual({ key: "chat" });
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Columns");
  await click("Close");
  await reload();
  expect(mode()).toBe("group-columns");
  window.history.replaceState(null, "", "/?layout=strip");
  await reload();
  expect(mode()).toBe("strip");
});

it("keeps the saved layout when a link has an unknown layout", async () => {
  await act(() => root.unmount());
  localStorage.setItem("onirigiri-t3:layout-mode", "group-columns");
  window.history.replaceState(null, "", "/?layout=unknown");
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(host.querySelector("[data-layout-mode]")!.getAttribute("data-layout-mode")).toBe(
    "group-columns",
  );
});

it("exposes the preferences and keyboard shortcuts as named icon buttons", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  const dialog = document.querySelector(".spatial-settings")!;
  const options = dialog.querySelectorAll('[aria-label="Workspace options"] button[aria-pressed]');
  expect(options).toHaveLength(4);
  for (const option of options) {
    expect(option.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(option.getAttribute("aria-pressed")).toMatch(/^(true|false)$/);
    const id = option.getAttribute("aria-describedby");
    expect(document.getElementById(id!)?.textContent).toBeTruthy();
    expect(option.querySelector("span")?.firstChild?.textContent).toBe(
      option.getAttribute("aria-label"),
    );
  }
  const grid = dialog.querySelector('[aria-label="Workspace options"]')!;
  expect(grid).not.toBeNull();
  expect(button("Keyboard shortcuts").getAttribute("aria-haspopup")).toBe("dialog");
  await click("Keyboard shortcuts");
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  expect(document.querySelector(".spatial-settings")).toBe(dialog);
});

it("defaults to auto centering and remembers fixed alignment and returning to auto", async () => {
  const open = async () => {
    await click("Workspace controls");
    await click("Advanced workspace controls");
  };
  const remount = async () => {
    await act(() => root.render(null));
    await act(() => root.render(<Workspace />));
    await open();
  };
  await open();
  expect(button("Auto alignment").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".spatial-alignment-result")?.textContent).toContain("Left");
  await click("Left");
  expect(button("Left").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".spatial-alignment-result")).toBeNull();
  expect(document.querySelector(".spatial-settings")?.textContent).toContain(
    "Auto centers in workspaces 1600 px or wider.",
  );
  await click("Center");
  await remount();
  expect(button("Auto alignment").getAttribute("aria-pressed")).toBe("false");
  expect(button("Center").getAttribute("aria-pressed")).toBe("true");
  await click("Left");
  await remount();
  expect(button("Left").getAttribute("aria-pressed")).toBe("true");
  await click("Auto alignment");
  await remount();
  expect(button("Auto alignment").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".spatial-alignment-result")?.textContent).toContain("Left");
});

it("keeps alignment for Always while If needed only reveals clipped panes", async () => {
  const open = async () => {
    await click("Workspace controls");
    await click("Advanced workspace controls");
  };
  await open();
  const segmentButton = (label: string, value: string) =>
    Array.from(
      document.querySelector('[aria-label="' + label + '"]')!.querySelectorAll("button"),
    ).find((b) => b.textContent === value)!;
  expect(segmentButton("Move camera X", "If needed").getAttribute("aria-pressed")).toBe("true");
  expect(segmentButton("Move camera Y", "Always").getAttribute("aria-pressed")).toBe("true");
  expect(button("Aligned").getAttribute("aria-pressed")).toBe("true");
  await click("Left");
  await setSegment("Move camera Y", "If needed");
  expect(document.querySelector('[aria-label="Focus position"]')).toBeNull();
  expect(document.querySelector('[aria-label="Pane alignment"]')).toBeNull();
  await click("Strip");
  expect(document.querySelector('[aria-label="Move camera Y"]')).toBeNull();
  expect(segmentButton("Move camera X", "If needed").getAttribute("aria-pressed")).toBe("true");
  await act(() => root.render(null));
  await act(() => root.render(<Workspace />));
  await open();
  expect(segmentButton("Move camera X", "If needed").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector('[aria-label="Pane alignment"]')).toBeNull();
  await setSegment("Move camera X", "Always");
  expect(button("Aligned").getAttribute("aria-pressed")).toBe("true");
  expect(button("Left").getAttribute("aria-pressed")).toBe("true");
  await click("Nearest edge");
  await setSegment("Move camera X", "If needed");
  await setSegment("Move camera X", "Always");
  expect(button("Nearest edge").getAttribute("aria-pressed")).toBe("true");
});

async function setSegment(label: string, value: string) {
  const group = document.querySelector('[aria-label="' + label + '"]')!;
  const option = Array.from(group.querySelectorAll("button")).find((b) => b.textContent === value)!;
  await act(() => option.click());
}

it("keeps overview and normal maps independent across toolbar toggles and reloads", async () => {
  await click("Workspace controls");
  await click("Minimap");
  await click("Advanced workspace controls");
  await act(() =>
    document.querySelector<HTMLButtonElement>('.spatial-settings [aria-label="Minimap"]')!.click(),
  );
  expect(settings()).toMatchObject({
    showMinimap: false,
    overviewMinimap: true,
    overviewStatuses: false,
  });
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace overview />));
  await click("Workspace controls");
  expect(button("Minimap").getAttribute("aria-pressed")).toBe("true");
  await click("Minimap");
  expect(settings()).toMatchObject({ showMinimap: false, overviewMinimap: false });
  await act(() => root.render(<Workspace />));
  await click("Minimap");
  expect(settings()).toMatchObject({ showMinimap: true, overviewMinimap: false });
});

it("remembers overview statuses independently of the minimap", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Chat statuses");
  expect(settings()).toMatchObject({ overviewStatuses: true, showMinimap: true });
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings().overviewStatuses).toBe(true);
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Chat statuses");
  expect(settings().overviewStatuses).toBe(false);
});

it("fits a chosen grid, keeps Strip one row, and remembers manual sizes", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Fit to window");
  expect(document.querySelector('[aria-label="Pane alignment"]')).not.toBeNull();
  expect(settings()).toMatchObject({ fitWindow: true, fitAcross: 3, fitDown: 2 });
  await setSegment("Panes across", "2");
  await setSegment("Rows down", "3");
  await click("Strip");
  expect(document.querySelector('[aria-label="Rows down"]')).toBeNull();
  expect(settings()).toMatchObject({ fitWindow: true, fitAcross: 2, fitDown: 3 });
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings()).toMatchObject({ fitWindow: true, fitAcross: 2, fitDown: 3 });
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("2D");
  await click("Manual");
  expect(settings()).toMatchObject({ fitWindow: false, rowHeight: "viewport", columnWidth: 840 });
});

it("remembers a fit-to-window breakpoint and exposes manual sizes below it", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Fit to window");
  expect(settings().fitBreakpoint).toBe(0);
  expect(document.querySelector('[aria-label="Column width in pixels"]')).toBeNull();
  const input = host.querySelector<HTMLInputElement>(
    'input[aria-label="Use Manual sizes below width in pixels"]',
  )!;
  const setInput = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(() => {
    setInput.call(input, "1600");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(settings().fitBreakpoint).toBe(1600);
  expect(document.querySelector('[aria-label="Column width in pixels"]')).not.toBeNull();
  await act(() => {
    setInput.call(input, "2000");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  expect(settings().fitBreakpoint).toBe(2000);
  await act(() => root.unmount());
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(settings()).toMatchObject({ fitWindow: true, fitBreakpoint: 2000 });
});

it("applies and validates workspace settings edited as JSON", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Edit JSON");
  const editor = host.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Workspace settings JSON"]',
  )!;
  expect(editor).not.toBeNull();
  const setValue = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value",
  )!.set!;
  await act(() => {
    setValue.call(editor, "{invalid");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Apply JSON");
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("valid JSON");
  await act(() => {
    setValue.call(
      editor,
      JSON.stringify({ fitWindow: true, fitBreakpoint: 1800, fitAcross: 4, columnWidth: 720 }),
    );
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Apply JSON");
  expect(settings()).toMatchObject({
    fitWindow: true,
    fitBreakpoint: 1800,
    fitAcross: 4,
    columnWidth: 720,
  });
});

function flyoutChoice(name: string) {
  const label = [...host.querySelectorAll("fieldset[aria-label='Flyout buttons'] label")].find(
    (item) => item.textContent === name,
  );
  return label?.querySelector("input");
}

async function toggleFlyoutChoice(name: string) {
  const choice = flyoutChoice(name);
  if (!choice) throw new Error("Missing flyout choice " + name);
  await act(() => choice.click());
}

it("defaults to an empty flyout where the Onirigiri button opens Workspace settings directly", async () => {
  await act(() => root.unmount());
  localStorage.clear();
  root = createRoot(host);
  await act(() => root.render(<Workspace />));
  expect(host.querySelector(".spatial-workspace-controls__reveal")).toBeNull();
  expect(host.querySelectorAll("[data-spatial-workspace-controls] button")).toHaveLength(1);
  await click("Workspace settings");
  expect(document.querySelector(".spatial-settings")).not.toBeNull();
});

it("switches to Groups layout when Labs Thread groups is enabled unless Freeform was explicitly chosen", async () => {
  await act(() => root.unmount());
  localStorage.clear();
  root = createRoot(host);
  await act(() => root.render(<Workspace threadGroupsEnabled={false} />));
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("freeform");

  await act(() => root.render(<Workspace threadGroupsEnabled={true} />));
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("group-rows");

  await click("Workspace settings");
  await click("Freeform");
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("freeform");

  await act(() => root.render(<Workspace threadGroupsEnabled={false} />));
  await act(() => root.render(<Workspace threadGroupsEnabled={true} />));
  expect(localStorage.getItem("onirigiri-t3:layout-mode")).toBe("freeform");
});

it("edits the flyout explicitly, remembers a settings-only button and can add actions back", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  expect(flyoutChoice("Minimap")).toBeUndefined();
  await click("Edit flyout");
  expect(flyoutChoice("Overview")).toBeUndefined();
  for (const item of ["Minimap", "Empty slots", "Strip / 2D"]) await toggleFlyoutChoice(item);
  expect(settings().showMinimap).toBe(true);
  expect(settings().showGrid).toBe(false);
  await click("Done editing flyout");
  expect(flyoutChoice("Minimap")).toBeUndefined();
  await click("Close");
  expect(document.activeElement).toBe(button("Workspace settings"));
  await act(() => root.render(<Workspace key="reload" />));
  await pointer("pointerenter");
  expect(host.querySelector(".spatial-workspace-controls__reveal")).toBeNull();
  expect(host.querySelectorAll("[data-spatial-workspace-controls] button")).toHaveLength(1);
  await click("Workspace settings");
  await click("Edit flyout");
  await toggleFlyoutChoice("Keyboard shortcuts");
  await toggleFlyoutChoice("Minimap");
  await key(flyoutChoice("Minimap")!, "Escape");
  expect(document.activeElement).toBe(button("Edit flyout"));
  expect(flyoutChoice("Minimap")).toBeUndefined();
  await click("Close");
  expect(document.activeElement).toBe(button("Workspace controls"));
  await click("Workspace controls");
  expect(button("Show keyboard shortcuts")).toBeTruthy();
  expect(host.querySelector('[aria-label="Show grid"]')).toBeNull();
  await click("Minimap");
  expect(settings().showMinimap).toBe(false);
});

it("lets navigation actions be removed when the bar is in the flyout", async () => {
  await click("Workspace controls");
  await click("Advanced workspace controls");
  await click("Navigation bar");
  await click("Edit flyout");
  for (const item of ["Overview", "Direction arrows", "Minimap", "Empty slots", "Strip / 2D"])
    await toggleFlyoutChoice(item);
  await click("Close");
  expect(settings().flyout).toEqual([]);
  expect(button("Workspace settings")).toBeTruthy();
  await click("Workspace settings");
  expect(flyoutChoice("Overview")).toBeUndefined();
  await click("Edit flyout");
  await toggleFlyoutChoice("Overview");
  await click("Done editing flyout");
  await click("Close");
  await click("Workspace controls");
  expect(button("Overview").closest("[data-spatial-workspace-controls]")).toBeTruthy();
});
