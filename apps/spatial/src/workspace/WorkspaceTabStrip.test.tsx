// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { WorkspaceTabStrip } from "./WorkspaceTabStrip";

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
