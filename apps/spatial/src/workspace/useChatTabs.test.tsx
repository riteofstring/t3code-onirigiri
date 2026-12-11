// @vitest-environment jsdom
import { act, create } from "react-test-renderer";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { detachChat } from "./chatTabs";
import { useChatTabs } from "./useChatTabs";

let hook: ReturnType<typeof useChatTabs>;

function Probe() {
  hook = useChatTabs();
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem(
    "onirigiri-t3:chat-tabs",
    JSON.stringify([{ tabs: [{ id: "a" }, { id: "b" }, { id: "c" }], activeId: "a" }]),
  );
});

it("forgets a queued swap whose destination chat is closed", async () => {
  await act(() => {
    create(<Probe />);
  });
  await act(() => {
    for (const id of ["a", "b", "c"]) {
      hook.apply((groups) => detachChat(groups, id));
      hook.dropSwapsTo((to) => to === id);
    }
  });
  expect(hook.groups).toEqual([]);
  expect(hook.takeSwaps()).toEqual([]);
});

it("keeps a queued swap to a chat that stays open", async () => {
  await act(() => {
    create(<Probe />);
  });
  await act(() => {
    for (const id of ["a", "b"]) {
      hook.apply((groups) => detachChat(groups, id));
      hook.dropSwapsTo((to) => to === id);
    }
  });
  expect(hook.takeSwaps()).toEqual([{ from: "a", to: "c" }]);
});
