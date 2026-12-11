import { expect, it } from "vite-plus/test";

import { extendTabs, liveTabSelection, toggleTab } from "./tabSelection";

const tabs = ["a", "b", "c", "d", "e"];
const ids = (selection: { ids: ReadonlySet<string> } | null) =>
  selection ? tabs.filter((id) => selection.ids.has(id)) : [];

it("toggles tabs into a selection that starts with the active tab and drops below two", () => {
  const one = toggleTab(null, tabs, "b", "d");
  expect(ids(one)).toEqual(["b", "d"]);
  const two = toggleTab(one, tabs, "b", "e");
  expect(ids(two)).toEqual(["b", "d", "e"]);
  expect(two?.anchorId).toBe("e");
  const fewer = toggleTab(two, tabs, "b", "e");
  expect(ids(fewer)).toEqual(["b", "d"]);
  expect(fewer?.anchorId).toBe("b");
  expect(toggleTab(fewer, tabs, "b", "d")).toBeNull();
});

it("extends a range from the active tab or the last toggled tab, keeping earlier toggles", () => {
  expect(ids(extendTabs(null, tabs, "b", "d"))).toEqual(["b", "c", "d"]);
  expect(ids(extendTabs(null, tabs, "d", "a"))).toEqual(["a", "b", "c", "d"]);
  expect(extendTabs(null, tabs, "b", "b")).toBeNull();
  const toggled = toggleTab(null, tabs, "a", "c");
  const range = extendTabs(toggled, tabs, "a", "e");
  expect(ids(range)).toEqual(["a", "c", "d", "e"]);
  expect(ids(extendTabs(range, tabs, "a", "d"))).toEqual(["a", "c", "d"]);
});

it("forgets a selection once the active tab changes or a selected tab leaves", () => {
  const selection = toggleTab(null, tabs, "b", "d");
  expect(liveTabSelection(selection, tabs, "b")).toBe(selection);
  expect(liveTabSelection(selection, tabs, "c")).toBeNull();
  expect(liveTabSelection(selection, ["a", "b", "c"], "b")).toBeNull();
});
