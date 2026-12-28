import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

export interface SavedScrollPosition {
  top: number;
  atEnd: boolean;
}

export function PaneScrollState({
  positions,
  ready,
  children,
}: {
  positions: RefObject<SavedScrollPosition[]>;
  ready: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const remember = useRef(() => {});

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    let frame: number | null = null;
    const rememberSoon = () => {
      frame ??= requestAnimationFrame(() => {
        frame = null;
        remember.current();
      });
    };
    const heights = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(rememberSoon);
    let observed = new Set<Element>();
    remember.current = () => {
      const scrollers = [
        ...element.querySelectorAll<HTMLElement>(
          ".messages-timeline-scroll, [data-tool-group-scroll]",
        ),
      ];
      const contents = new Set(scrollers.flatMap((scroller) => scroller.firstElementChild ?? []));
      for (const content of observed) if (!contents.has(content)) heights?.unobserve(content);
      for (const content of contents) if (!observed.has(content)) heights?.observe(content);
      observed = contents;
      if (!restored.current) return;
      positions.current = scrollers.map((scroller) => ({
        top: scroller.scrollTop,
        atEnd: scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1,
      }));
    };
    element.addEventListener("scroll", rememberSoon, { capture: true, passive: true });
    return () => {
      element.removeEventListener("scroll", rememberSoon, true);
      if (frame !== null) cancelAnimationFrame(frame);
      heights?.disconnect();
      remember.current = () => {};
      restored.current = false;
    };
  }, [positions]);

  useLayoutEffect(() => {
    if (!ready || restored.current || !root.current) return;
    const scrollers = root.current.querySelectorAll<HTMLElement>(
      ".messages-timeline-scroll, [data-tool-group-scroll]",
    );
    scrollers.forEach((element, index) => {
      const saved = positions.current[index];
      if (saved)
        element.scrollTop = saved.atEnd ? element.scrollHeight - element.clientHeight : saved.top;
    });
    restored.current = true;
    remember.current();
  }, [positions, ready]);

  return (
    <div ref={root} className="h-full w-full">
      {children}
    </div>
  );
}
