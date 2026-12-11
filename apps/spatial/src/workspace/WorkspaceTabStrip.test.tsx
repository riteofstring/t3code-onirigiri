// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { stripScrollTarget, WorkspaceTabStrip } from "./WorkspaceTabStrip";

let host: HTMLDivElement;
let root: Root;
const onSelect = vi.fn();
const onMenu = vi.fn();
const tabs = ["a", "b", "c", "d"].map((id) => ({ id, title: id.toUpperCase() }));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  onSelect.mockReset();
  onMenu.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(activeId = "a", focused = true) {
  await act(() =>
    root.render(
      <WorkspaceTabStrip
        label="Tabs"
        tabs={tabs}
        activeId={activeId}
        focused={focused}
        onSelect={onSelect}
        onClose={vi.fn()}
        onMenu={onMenu}
      />,
    ),
  );
}
const tab = (id: string) => host.querySelector<HTMLElement>(`[data-spatial-tab-id="${id}"]`)!;
const click = (id: string, init: MouseEventInit = {}) =>
  act(() => {
    tab(id).dispatchEvent(new MouseEvent("click", { bubbles: true, ...init }));
  });
const picked = () =>
  [...host.querySelectorAll<HTMLElement>("[data-picked]")].map((el) => el.dataset.spatialTabId);
const menuSelection = async (id: string) => {
  await act(() => {
    tab(id).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  return onMenu.mock.calls.at(-1)![2];
};

it("selects tabs with Control-click and Shift-click without switching, and hands them to the menu", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  await render();
  await click("c", { ctrlKey: true });
  expect(picked()).toEqual(["c"]);
  expect(await menuSelection("c")).toEqual(["a", "c"]);
  await click("d", { shiftKey: true });
  expect(await menuSelection("a")).toEqual(["a", "c", "d"]);
  expect(onSelect).not.toHaveBeenCalled();
  await click("b");
  expect(picked()).toEqual([]);
  expect(onSelect).toHaveBeenCalledWith("b");
  expect(await menuSelection("b")).toEqual([]);
});

it("uses Command on macOS and drops the selection when the pane loses focus or the active tab changes", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  await render();
  await click("b", { ctrlKey: true });
  expect(picked()).toEqual([]);
  await click("b", { metaKey: true });
  expect(picked()).toEqual(["b"]);
  await render("a", false);
  expect(picked()).toEqual([]);
  await render("a", true);
  expect(picked()).toEqual([]);
  await click("c", { metaKey: true });
  expect(picked()).toEqual(["c"]);
  await render("c", true);
  expect(picked()).toEqual([]);
});

it("shows Previous and Next tabs arrows only toward hidden tabs and scrolls a page at a time", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const sizes = { scrollLeft: 0, scrollWidth: 1000, clientWidth: 400 };
  const scrollTo = vi.fn((options: ScrollToOptions) => {
    sizes.scrollLeft = options.left!;
  });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.role === "tablist" ? sizes.scrollWidth : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.role === "tablist" ? sizes.clientWidth : 0;
  });
  await render();
  const strip = host.querySelector<HTMLElement>("[role=tablist]")!;
  Object.defineProperty(strip, "scrollLeft", {
    get: () => sizes.scrollLeft,
    set: (value: number) => {
      sizes.scrollLeft = value;
    },
  });
  strip.scrollTo = scrollTo as never;
  const arrow = (name: string) => host.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`);
  await act(() => {
    strip.dispatchEvent(new Event("scroll"));
  });
  expect(arrow("Previous tabs")).toBeNull();
  await act(() => arrow("Next tabs")!.click());
  expect(scrollTo).toHaveBeenLastCalledWith({ left: 328, behavior: "instant" });
  await act(() => {
    strip.dispatchEvent(new Event("scroll"));
  });
  expect(arrow("Previous tabs")).not.toBeNull();
  await act(() => arrow("Next tabs")!.click());
  expect(sizes.scrollLeft).toBe(600);
  await act(() => {
    strip.dispatchEvent(new Event("scroll"));
  });
  expect(arrow("Next tabs")).toBeNull();
  await act(() => arrow("Previous tabs")!.click());
  expect(sizes.scrollLeft).toBe(272);
  expect(onSelect).not.toHaveBeenCalled();
});

it("snaps the last partial step to either end", () => {
  const strip = { scrollWidth: 1000, clientWidth: 400 };
  expect(stripScrollTarget({ ...strip, scrollLeft: 340 }, "start")).toBe(0);
  expect(stripScrollTarget({ ...strip, scrollLeft: 260 }, "end")).toBe(600);
  expect(stripScrollTarget({ scrollLeft: 0, scrollWidth: 400, clientWidth: 400 }, "end")).toBe(0);
});

it("keeps a selection made in an unfocused pane, and clears it with Escape", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  await render("a", false);
  await click("c", { ctrlKey: true });
  expect(picked()).toEqual(["c"]);
  expect(await menuSelection("c")).toEqual(["a", "c"]);
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(() => {
    tab("c").dispatchEvent(escape);
  });
  expect(escape.defaultPrevented).toBe(true);
  expect(picked()).toEqual([]);
  const later = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(() => {
    tab("c").dispatchEvent(later);
  });
  expect(later.defaultPrevented).toBe(false);
});
