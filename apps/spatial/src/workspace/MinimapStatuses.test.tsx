// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { MinimapStatusLayer } from "./MinimapStatuses";

it("tracks a tab stack's highest alert, clears read completions and follows the minimap cell", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const measure = vi.fn(() => 100);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const workspace = document.createElement("div");
  workspace.innerHTML =
    '<div data-onirigiri-slot="minimap"><svg><g><rect data-onirigiri-minimap-pane-id="thread:e:a"/></g></svg></div>';
  workspace.insertAdjacentHTML(
    "beforeend",
    '<div data-onirigiri-slot="stage"><div data-onirigiri-world-surface><div data-onirigiri-slot="pane" data-onirigiri-pane-id="thread:e:a"></div></div></div>',
  );
  const pane = workspace.querySelector<HTMLElement>('[data-onirigiri-slot="pane"]')!;
  pane.getBoundingClientRect = () => new DOMRect(20, 40, 300, 200);
  let overview = true;
  let minimap = true;
  const overlay = () => workspace.querySelector<HTMLElement>(".spatial-overview-statuses > span");
  const map = workspace.querySelector("svg")!;
  Object.defineProperties(map, {
    viewBox: { value: { baseVal: { width: 1000, height: 1000 } } },
    clientWidth: { get: measure },
    clientHeight: { value: 100 },
  });
  const cell = map.querySelector("rect")!;
  for (const [key, value] of Object.entries({ x: 10, y: 0, width: 200, height: 300 }))
    Object.defineProperty(cell, key, { value: { baseVal: { value } } });
  const root = createRoot(document.createElement("div"));
  const paneId = "thread:e:a";
  const panes = [{ paneId, title: "A", surfaceKind: "thread" as const }];
  const groups = [
    { activeId: paneId, hostId: paneId, tabs: [{ id: paneId }, { id: "thread:e:b" }] },
  ];
  const a = { id: "a", environmentId: "e", runtime: null, lastVisitedAt: "2026-01-01" };
  const b = { ...a, id: "b" };
  const render = async (...threads: object[]) => {
    await act(() =>
      root.render(
        <MinimapStatusLayer
          overview={overview}
          minimap={minimap}
          now="2026-01-03"
          threads={threads as EnvironmentThreadShell[]}
          visits={{}}
          workspace={workspace}
          panes={panes}
          groups={groups}
        />,
      ),
    );
    return map.querySelector("[data-status]")?.getAttribute("data-status");
  };
  try {
    const working = { ...a, runtime: { status: "running" } };
    expect(await render(working, { ...b, hasPendingApprovals: true })).toBe("approval");
    expect(map.querySelectorAll("[data-status]")).toHaveLength(1);
    expect(map.querySelector("[data-status]")?.getAttribute("transform")).toBe(
      "translate(110 150) scale(10)",
    );
    const reads = measure.mock.calls.length;
    map.viewBox.baseVal.width = 2000;
    map.setAttribute("viewBox", "0 0 2000 1000");
    await Promise.resolve();
    expect(map.querySelector("[data-status]")?.getAttribute("transform")).toBe(
      "translate(110 150) scale(11.25)",
    );
    expect(measure).toHaveBeenCalledTimes(reads);
    map.viewBox.baseVal.width = 1000;
    expect(pane.hasAttribute("data-spatial-status")).toBe(true);
    expect(overlay()?.textContent).toBe("Approval");
    expect(overlay()?.style.transform).toBe("translate3d(170px, 140px, 0) translate(-50%, -50%)");
    overview = false;
    expect(await render(working)).toBe("working");
    expect(overlay()).toBeNull();
    expect(pane.hasAttribute("data-spatial-status")).toBe(false);
    cell.x.baseVal.value = 50;
    cell.setAttribute("x", "50");
    await Promise.resolve();
    expect(map.querySelector("[data-status]")?.getAttribute("transform")).toBe(
      "translate(150 150) scale(10)",
    );
    expect(await render(working, b)).toBe("working");
    expect(await render(working, { ...b, runtime: { status: "failed" } })).toBe("failed");
    expect(
      await render(working, { ...b, runtime: { status: "failed", lastErrorClass: "usage_limit" } }),
    ).toBe("limited");
    const done = { ...b, latestRun: { status: "completed", completedAt: "2026-01-02" } };
    expect(await render(a, done)).toBe("done");
    overview = true;
    minimap = false;
    expect(await render(a, done)).toBeUndefined();
    expect(overlay()?.textContent).toBe("Done");
    minimap = true;
    expect(await render(a, { ...done, lastVisitedAt: "2026-01-03" })).toBeUndefined();
    expect(overlay()).toBeNull();
    expect(pane.hasAttribute("data-spatial-status")).toBe(false);
    expect(await render(a, { ...done, environmentId: "other" })).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
