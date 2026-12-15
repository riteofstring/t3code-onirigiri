import { describe, expect, it } from "vite-plus/test";
import { paneBoxInStage, parseTransform2D } from "./worldPaneGeometry";

describe("worldPaneGeometry", () => {
  it("parses both translate and translate3d transforms with and without scale", () => {
    expect(parseTransform2D("translate3d(-120.5px, 42px, 0px)")).toEqual({
      x: -120.5,
      y: 42,
      scale: 1,
    });
    expect(parseTransform2D("translate3d(10px, 20px, 0px) scale(0.5)")).toEqual({
      x: 10,
      y: 20,
      scale: 0.5,
    });
    expect(parseTransform2D("translate(10px, 20px) scale(0.75)")).toEqual({
      x: 10,
      y: 20,
      scale: 0.75,
    });
    expect(parseTransform2D("translate(10px, 20px)")).toEqual({
      x: 10,
      y: 20,
      scale: 1,
    });
    expect(parseTransform2D("")).toBeNull();
  });

  it("computes scaled pane bounds from real translate() pane transforms without calling getBoundingClientRect", () => {
    const pane = {
      style: {
        transform: "translate(100px, 40px) scale(0.5)",
        width: "800px",
        height: "600px",
      },
      offsetWidth: 800,
      getBoundingClientRect() {
        throw new Error("should not call getBoundingClientRect");
      },
    } as unknown as HTMLElement;
    const box = paneBoxInStage(pane, { x: 20, y: 10, scale: 0.5 }, () => ({ left: 0, top: 0 }));
    expect(box).toEqual({
      left: 70,
      top: 30,
      width: 200,
      height: 150,
      unscaledWidth: 800,
    });
  });

  it("falls back to getBoundingClientRect when inline transforms are absent", () => {
    const pane = {
      style: { transform: "", width: "", height: "" },
      offsetWidth: 800,
      getBoundingClientRect: () => ({ left: 150, top: 80, width: 400, height: 300 }),
    } as unknown as HTMLElement;
    const box = paneBoxInStage(pane, null, () => ({ left: 50, top: 20 }));
    expect(box).toEqual({
      left: 100,
      top: 60,
      width: 400,
      height: 300,
      unscaledWidth: 800,
    });
  });
});
