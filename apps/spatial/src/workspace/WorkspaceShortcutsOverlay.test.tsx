// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { SHORTCUT_HOLD_MS, WorkspaceShortcutsOverlay } from "./WorkspaceShortcutsOverlay";

const option = (key: string, shiftKey = false) => ({
  altKey: true,
  ctrlKey: false,
  key,
  metaKey: false,
  shiftKey,
});
const shortcuts = {
  focusLeft: [{ ...option("ArrowLeft"), ctrlKey: true }, option("ArrowLeft", true)],
  movePaneLeft: [{ ...option("ArrowLeft"), ctrlKey: true, shiftKey: true }],
  toggleOverview: [{ ...option("o"), whileEditing: true }],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const overlay = () => document.querySelector<HTMLElement>("[data-spatial-shortcuts-overlay]");
const key = (type: "keydown" | "keyup", init: KeyboardEventInit) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, init));
  });
const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
async function render(active = true) {
  await act(() => root.render(<WorkspaceShortcutsOverlay active={active} shortcuts={shortcuts} />));
}

it("shows the Option shortcuts after a hold and hides them on release", async () => {
  await render();
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS - 1);
  expect(overlay()).toBeNull();
  await wait(1);
  expect(overlay()?.getAttribute("aria-label")).toBe("Option shortcuts");
  const rows = [...overlay()!.querySelectorAll("dt")].map((row) => row.textContent);
  expect(rows).toContain("Move between panes while typing");
  expect(rows).toContain("Overview");
  expect(rows).toContain("New pane");
  expect(rows).toContain("Close the tab");
  expect(rows).not.toContain("Move between panes");
  expect(rows).not.toContain("Move the focused pane");
  expect(rows).not.toContain("Next tab in the pane");
  const keys = (label: string) =>
    [...overlay()!.querySelectorAll("dt")].find((row) => row.textContent === label)!
      .nextElementSibling!.textContent;
  expect(keys("New pane")).toBe("N");
  expect(keys("Move between panes while typing")).toBe("⇧ ShiftArrows");
  await key("keyup", { key: "Alt" });
  expect(overlay()).toBeNull();
});

it("never shows when another key joins the hold, or for Command and Control chords", async () => {
  await render();
  await key("keydown", { key: "Alt", altKey: true });
  await key("keydown", { key: "n", code: "KeyN", altKey: true });
  await wait(SHORTCUT_HOLD_MS * 2);
  expect(overlay()).toBeNull();
  await key("keyup", { key: "Alt" });
  await key("keydown", { key: "Meta", metaKey: true });
  await key("keydown", { key: "Alt", altKey: true, metaKey: true });
  await wait(SHORTCUT_HOLD_MS * 2);
  expect(overlay()).toBeNull();
  await key("keyup", { key: "Alt" });
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS);
  expect(overlay()).not.toBeNull();
  await key("keydown", { key: "Shift", altKey: true, shiftKey: true });
  expect(overlay()).not.toBeNull();
  await key("keydown", { key: "T", code: "KeyT", altKey: true, shiftKey: true });
  expect(overlay()).toBeNull();
});

it("stays away while inactive or behind a modal dialog", async () => {
  await render(false);
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS);
  expect(overlay()).toBeNull();
  await key("keyup", { key: "Alt" });
  await render(true);
  const dialog = document.createElement("dialog");
  dialog.setAttribute("open", "");
  document.body.append(dialog);
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS);
  expect(overlay()).toBeNull();
});

it("hides on a click or when the window loses focus, and ignores a repeating Option", async () => {
  await render();
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS);
  expect(overlay()).not.toBeNull();
  await act(() => {
    window.dispatchEvent(new Event("pointerdown"));
  });
  expect(overlay()).toBeNull();
  await key("keyup", { key: "Alt" });
  await key("keydown", { key: "Alt", altKey: true });
  await wait(SHORTCUT_HOLD_MS);
  expect(overlay()).not.toBeNull();
  await act(() => {
    window.dispatchEvent(new Event("blur"));
  });
  expect(overlay()).toBeNull();
  await key("keydown", { key: "Alt", altKey: true, repeat: true });
  await wait(SHORTCUT_HOLD_MS * 2);
  expect(overlay()).toBeNull();
});
