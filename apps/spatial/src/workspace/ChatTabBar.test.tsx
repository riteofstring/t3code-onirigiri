// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { ChatTabBar } from "./ChatTabBar";

vi.mock("@t3tools/web/src/state/entities", () => ({
  useVisibleThreadShells: () => [{ environmentId: "env 1", id: "t/1", title: "First" }],
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("opens a tab's menu with its thread link, the pane's tabs, and no browser menu", async () => {
  const onMenu = vi.fn();
  await act(() =>
    root.render(
      <ChatTabBar
        group={{
          hostId: "thread:env 1:t/1",
          tabs: [{ id: "thread:env 1:t/1" }, { id: "draft:x" }],
          activeId: "draft:x",
        }}
        paneId="draft:x"
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onDragStart={vi.fn()}
        onMenu={onMenu}
        focused
      />,
    ),
  );
  const menu = (id: string) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    host.querySelector(`[data-spatial-tab-id="${id}"]`)!.dispatchEvent(event);
    return event;
  };
  expect(menu("thread:env 1:t/1").defaultPrevented).toBe(true);
  expect(onMenu.mock.calls[0]![0]).toEqual({
    kind: "chat",
    tabId: "thread:env 1:t/1",
    paneId: "draft:x",
    tabIds: ["thread:env 1:t/1", "draft:x"],
    copyText: `${window.location.origin}/env%201/t%2F1`,
    selectedIds: [],
  });
  menu("draft:x");
  expect(onMenu.mock.calls[1]![0]).toMatchObject({ tabId: "draft:x", copyText: null });
});
