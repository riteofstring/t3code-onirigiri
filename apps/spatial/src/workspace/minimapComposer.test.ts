// @vitest-environment jsdom
import { expect, it, vi } from "vite-plus/test";
import { watchMinimapComposer } from "./minimapComposer";

it("yields the minimap corner only to the overlapping focused composer", () => {
  const stage = document.createElement("div");
  stage.innerHTML =
    '<div data-chat-composer-surface="true"><input></div><div data-onirigiri-slot="minimap"></div>';
  document.body.append(stage);
  const input = stage.querySelector("input")!;
  const map = stage.lastElementChild as HTMLElement;
  stage.getBoundingClientRect = () => new DOMRect(200, 0, 800, 600);
  map.getBoundingClientRect = () => new DOMRect(892, 350, 96, 238);
  let intersect!: (visible: boolean) => void;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
        expect(options.root).toBe(stage);
        expect(options.rootMargin).toBe("-350px -12px -12px -692px");
        intersect = (isIntersecting) =>
          callback(
            [{ isIntersecting } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
      }
      observe(subject: Element) {
        expect(subject).toBe(input.parentElement);
      }
      disconnect() {}
    },
  );
  const stop = watchMinimapComposer(stage);
  try {
    input.focus();
    intersect(false);
    expect(map.style.visibility).toBe("");
    intersect(true);
    expect(map.style.visibility).toBe("hidden");
    intersect(false);
    expect(map.style.visibility).toBe("");
    intersect(true);
    input.blur();
    intersect(true);
    expect(map.style.visibility).toBe("");
  } finally {
    stop?.();
    stage.remove();
    vi.unstubAllGlobals();
  }
});
