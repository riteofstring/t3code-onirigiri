// @vitest-environment jsdom
import type { ThreadGroup } from "@t3tools/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { GroupLabels } from "./GroupLabels";

const originalResizeObserver = globalThis.ResizeObserver;

function makeWorkspace(
  panes: ReadonlyArray<{
    id: string;
    left: number;
    top: number;
    width: number;
    height: number;
    focused?: boolean;
  }>,
) {
  const host = document.createElement("div");
  const workspace = document.createElement("div");
  const stage = document.createElement("div");
  stage.dataset.onirigiriSlot = "stage";
  stage.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 600 });
  const world = document.createElement("div");
  world.dataset.onirigiriWorldSurface = "true";
  world.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
  for (const spec of panes) {
    const pane = document.createElement("div");
    pane.dataset.onirigiriSlot = "pane";
    pane.dataset.onirigiriPaneId = spec.id;
    pane.dataset.focused = String(Boolean(spec.focused));
    pane.style.transform = `translate3d(${spec.left}px, ${spec.top}px, 0px)`;
    pane.style.width = `${spec.width}px`;
    pane.style.height = `${spec.height}px`;
    world.appendChild(pane);
  }
  stage.appendChild(world);
  workspace.appendChild(stage);
  host.appendChild(workspace);
  document.body.appendChild(host);
  return { host, workspace, stage, world };
}

describe("GroupLabels", () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    document.body.innerHTML = "";
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it("renders colored row bands, rail labels, and pane attributes only for colored groups", () => {
    const { workspace, stage, world } = makeWorkspace([
      { id: "p1", left: 0, top: 20, width: 400, height: 180, focused: true },
      { id: "p2", left: 0, top: 220, width: 400, height: 180 },
      { id: "p3", left: 0, top: 420, width: 400, height: 160 },
    ]);
    const colored: ThreadGroup = {
      id: "g-emerald",
      name: "Backend",
      icon: { kind: "lucide", name: "server", color: "emerald" },
    };
    const emoji: ThreadGroup = {
      id: "g-emoji",
      name: "Ideas",
      icon: { kind: "emoji", emoji: "🔥" },
    };
    const labels = new Map<string, ThreadGroup | null>([
      ["p1", colored],
      ["p2", emoji],
      ["p3", null],
    ]);

    const mount = document.createElement("div");
    document.body.appendChild(mount);
    const root = createRoot(mount);
    act(() => {
      root.render(<GroupLabels workspace={workspace} labels={labels} columns={false} overview />);
    });

    const bandsContainer = stage.querySelector<HTMLElement>(".spatial-group-bands");
    expect(bandsContainer?.dataset.axis).toBe("rows");
    expect(bandsContainer?.dataset.overview).toBe("true");
    const bands = [...stage.querySelectorAll<HTMLElement>(".spatial-group-band")];
    expect(bands).toHaveLength(1);
    expect(bands[0]?.dataset.groupColor).toBe("emerald");
    expect(bands[0]?.dataset.active).toBe("true");
    expect(bands[0]?.style.top).toBe("20px");
    expect(bands[0]?.style.height).toBe("180px");

    const labelEls = [...workspace.querySelectorAll<HTMLElement>(".spatial-group-label")];
    expect(labelEls).toHaveLength(3);
    expect(labelEls[0]?.dataset.groupColor).toBe("emerald");
    expect(labelEls[1]?.dataset.groupColor).toBeUndefined();
    expect(labelEls[2]?.dataset.groupColor).toBeUndefined();

    const panes = [...world.querySelectorAll<HTMLElement>('[data-onirigiri-slot="pane"]')];
    expect(panes[0]?.dataset.groupColor).toBe("emerald");
    expect(panes[1]?.dataset.groupColor).toBeUndefined();
    expect(panes[2]?.dataset.groupColor).toBeUndefined();

    act(() => {
      root.unmount();
    });
    expect(panes[0]?.dataset.groupColor).toBeUndefined();
  });

  it("positions colored column bands horizontally and hides rail labels outside overview", () => {
    const { workspace, stage } = makeWorkspace([
      { id: "p1", left: 40, top: 0, width: 260, height: 500, focused: true },
      { id: "p2", left: 320, top: 0, width: 280, height: 500 },
    ]);
    const sky: ThreadGroup = {
      id: "g-sky",
      name: "Frontend",
      icon: { kind: "lucide", name: "layout", color: "sky" },
    };
    const labels = new Map<string, ThreadGroup | null>([
      ["p1", sky],
      ["p2", null],
    ]);

    const mount = document.createElement("div");
    document.body.appendChild(mount);
    const root = createRoot(mount);
    act(() => {
      root.render(<GroupLabels workspace={workspace} labels={labels} columns overview={false} />);
    });

    expect(workspace.querySelector(".spatial-group-labels")).toBeNull();
    const bandsContainer = stage.querySelector<HTMLElement>(".spatial-group-bands");
    expect(bandsContainer?.dataset.axis).toBe("columns");
    expect(bandsContainer?.dataset.overview).toBe("false");
    const band = stage.querySelector<HTMLElement>(".spatial-group-band");
    expect(band?.dataset.groupColor).toBe("sky");
    expect(band?.style.left).toBe("40px");
    expect(band?.style.width).toBe("260px");

    act(() => {
      root.unmount();
    });
  });
});
