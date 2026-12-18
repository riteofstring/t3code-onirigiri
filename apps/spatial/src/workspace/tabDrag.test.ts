import { describe, expect, it } from "vite-plus/test";
import { resolveDropSide } from "./tabDrag";

describe("resolveDropSide", () => {
  const box = { left: 100, top: 100, width: 400, height: 348 };

  it("resolves all four drop edges below the tab strip when horizontal splits are allowed", () => {
    expect(resolveDropSide(box, 140, 260, 48, true)).toBe("left");
    expect(resolveDropSide(box, 460, 260, 48, true)).toBe("right");
    expect(resolveDropSide(box, 300, 170, 48, true)).toBe("above");
    expect(resolveDropSide(box, 300, 420, 48, true)).toBe("below");
  });

  it("restricts drop sides to above and below when horizontal splits are disabled", () => {
    expect(resolveDropSide(box, 110, 200, 48, false)).toBe("above");
    expect(resolveDropSide(box, 490, 400, 48, false)).toBe("below");
  });
});
