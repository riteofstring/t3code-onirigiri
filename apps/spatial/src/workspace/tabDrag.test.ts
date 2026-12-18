import { describe, expect, it } from "vite-plus/test";
import { resolveDropSide, splitAvailability } from "./tabDrag";

describe("resolveDropSide", () => {
  const box = { left: 100, top: 100, width: 640, height: 548 };

  it("resolves all four drop edges below the tab strip when horizontal splits are allowed", () => {
    expect(resolveDropSide(box, 140, 380, 48, true, true)).toBe("left");
    expect(resolveDropSide(box, 700, 380, 48, true, true)).toBe("right");
    expect(resolveDropSide(box, 420, 170, 48, true, true)).toBe("above");
    expect(resolveDropSide(box, 420, 620, 48, true, true)).toBe("below");
  });

  it("restricts drop sides when horizontal or vertical room is insufficient", () => {
    expect(resolveDropSide(box, 110, 200, 48, false, true)).toBe("above");
    expect(resolveDropSide(box, 720, 600, 48, false, true)).toBe("below");
    expect(resolveDropSide(box, 200, 600, 48, true, false)).toBe("left");
    expect(resolveDropSide(box, 650, 170, 48, true, false)).toBe("right");
    expect(resolveDropSide(box, 420, 380, 48, false, false)).toBeNull();
  });

  it("gates split availability by minimum functional pane width and height", () => {
    expect(splitAvailability({ width: 1200, height: 800 })).toEqual({
      horizontal: true,
      vertical: true,
    });
    expect(splitAvailability({ width: 420, height: 600 })).toEqual({
      horizontal: false,
      vertical: true,
    });
    expect(splitAvailability({ width: 800, height: 360 })).toEqual({
      horizontal: true,
      vertical: false,
    });
    expect(splitAvailability({ width: 420, height: 360 })).toEqual({
      horizontal: false,
      vertical: false,
    });
  });
});
