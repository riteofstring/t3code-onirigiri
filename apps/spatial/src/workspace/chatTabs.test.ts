import { expect, it } from "vite-plus/test";

import {
  chainSwaps,
  chatTabGroupOf,
  detachChat,
  joinChat,
  moveChatTab,
  parkedChatIds,
  pruneChatTabs,
  readChatTabGroups,
  selectChatTab,
  stepChatTab,
} from "./chatTabs";

const ids = (groups: ReturnType<typeof joinChat>["groups"]) =>
  groups.map((group) => [group.tabs.map((tab) => tab.id), group.activeId]);

it("joins chats into a pane as tabs and reports which chat takes each cell", () => {
  const first = joinChat([], "a", "b");
  expect(ids(first.groups)).toEqual([[["a", "b"], "b"]]);
  expect(first.groups[0]?.hostId).toBe("a");
  expect(first.swaps).toEqual([{ from: "a", to: "b" }]);
  expect(parkedChatIds(first.groups)).toEqual(new Set(["a"]));

  const second = joinChat(first.groups, "b", "c", 0);
  expect(ids(second.groups)).toEqual([[["c", "a", "b"], "c"]]);
  expect(second.groups[0]?.hostId).toBe("a");
  expect(second.swaps).toEqual([{ from: "b", to: "c" }]);

  const moved = joinChat(second.groups, "x", "c");
  expect(ids(moved.groups)).toEqual([
    [["a", "b"], "a"],
    [["x", "c"], "c"],
  ]);
  expect(moved.swaps).toEqual([
    { from: "c", to: "a" },
    { from: "x", to: "c" },
  ]);
  expect(joinChat(moved.groups, "c", "c")).toEqual({ groups: moved.groups, swaps: [] });
});

it("selects, steps, reorders and detaches tabs, dissolving a group left with one chat", () => {
  const { groups } = joinChat(joinChat([], "a", "b").groups, "b", "c");
  expect(selectChatTab(groups, "a").swaps).toEqual([{ from: "c", to: "a" }]);
  expect(selectChatTab(groups, "c").swaps).toEqual([]);
  expect(stepChatTab(groups, "c", 1).swaps).toEqual([{ from: "c", to: "a" }]);
  expect(chatTabGroupOf(moveChatTab(groups, "a", 2), "a")!.tabs.map((tab) => tab.id)).toEqual([
    "b",
    "c",
    "a",
  ]);

  const parked = detachChat(groups, "a");
  expect(ids(parked.groups)).toEqual([[["b", "c"], "c"]]);
  expect(parked.groups[0]?.hostId).toBe("c");
  expect(parked.swaps).toEqual([]);
  const shown = detachChat(parked.groups, "c");
  expect(shown.groups).toEqual([]);
  expect(shown.swaps).toEqual([{ from: "c", to: "b" }]);
});

it("drops chats that no longer exist and reads only valid saved groups", () => {
  const { groups } = joinChat(joinChat([], "a", "b").groups, "b", "c");
  const pruned = pruneChatTabs(groups, new Set(["a", "b"]));
  expect(ids(pruned.groups)).toEqual([[["a", "b"], "b"]]);
  expect(pruned.swaps).toEqual([{ from: "c", to: "b" }]);

  expect(
    ids(
      readChatTabGroups([
        { tabs: [{ id: "a" }, { id: "b" }], activeId: "z" },
        { tabs: [{ id: "b" }, { id: "c" }], activeId: "c" },
        { tabs: [{ id: "d" }, { id: 3 }, { id: "e" }], activeId: "e" },
        "bad",
      ]),
    ),
  ).toEqual([
    [["a", "b"], "a"],
    [["d", "e"], "e"],
  ]);
});

it("chains queued swaps through chats that never got shown", () => {
  expect(chainSwaps([{ from: "a", to: "b" }], [{ from: "b", to: "c" }])).toEqual([
    { from: "a", to: "c" },
  ]);
  expect(chainSwaps([{ from: "a", to: "b" }], [{ from: "b", to: "a" }])).toEqual([]);
  expect(chainSwaps([{ from: "a", to: "b" }], [{ from: "x", to: "y" }])).toEqual([
    { from: "a", to: "b" },
    { from: "x", to: "y" },
  ]);
  const { groups } = joinChat(joinChat([], "a", "b").groups, "b", "c");
  const shown = selectChatTab(groups, "a").groups;
  expect(pruneChatTabs(shown, new Set(["c"])).swaps).toEqual([{ from: "a", to: "c" }]);
});
