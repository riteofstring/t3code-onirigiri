import { openContextMenuFromKeyboard } from "@t3tools/web/src/contextMenuSource";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import {
  extendTabs,
  isTabToggleClick,
  liveTabSelection,
  toggleTab,
  type TabSelection,
} from "./tabSelection";

export interface WorkspaceTab {
  readonly id: string;
  readonly title: string;
  readonly icon?: ReactNode;
  readonly tooltip?: string;
}

export interface WorkspaceTabStripProps {
  readonly tabs: readonly WorkspaceTab[];
  readonly activeId: string;
  readonly label: string;
  readonly variant?: "bar" | "header";
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onDragStart?: ((id: string, event: React.PointerEvent<HTMLElement>) => void) | undefined;
  readonly onMenu?:
    | ((id: string, event: React.MouseEvent<HTMLElement>, selectedIds: readonly string[]) => void)
    | undefined;
  readonly focused?: boolean | undefined;
}

const JOIN_MOTION_MS = 150;
const STRIP_FADE_PX = 24;
const STRIP_PADDING_PX = 12;

export function stripScrollTarget(
  strip: { scrollLeft: number; scrollWidth: number; clientWidth: number },
  side: "start" | "end",
): number {
  const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
  const distance = Math.max(
    strip.clientWidth - 2 * (STRIP_PADDING_PX + STRIP_FADE_PX),
    strip.clientWidth / 2,
  );
  if (side === "start") {
    const target = Math.max(0, strip.scrollLeft - distance);
    return target < STRIP_FADE_PX ? 0 : target;
  }
  const target = Math.min(max, strip.scrollLeft + distance);
  return max - target < STRIP_FADE_PX ? max : target;
}

function StripScrollButton({
  side,
  strip,
}: {
  side: "start" | "end";
  strip: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={side === "start" ? "Previous tabs" : "Next tabs"}
      data-strip-scroll-button={side}
      className={`absolute top-1/2 z-10 flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/10 hover:text-foreground ${side === "start" ? "left-0.5" : "right-0.5"}`}
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => {
        const element = strip.current;
        if (!element) return;
        element.scrollTo({
          left: stripScrollTarget(element, side),
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        });
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={side === "start" ? "M10 3.5L5.5 8l4.5 4.5" : "M6 3.5L10.5 8 6 12.5"} />
      </svg>
    </button>
  );
}
export const TAB_BAR_FILL =
  "bg-[color-mix(in_oklab,var(--foreground)_6%,var(--background))] dark:bg-[color-mix(in_oklab,var(--foreground)_14%,var(--background))]";

export function WorkspaceTabStrip({
  tabs,
  activeId,
  label,
  variant = "bar",
  onSelect,
  onClose,
  onDragStart,
  onMenu,
  focused = true,
}: WorkspaceTabStripProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [join, setJoin] = useState<{ x: number; width: number; animate: boolean } | null>(null);
  const shownRef = useRef<string | null>(null);
  const [overflow, setOverflow] = useState({ start: false, end: false });
  const [selection, setSelection] = useState<TabSelection | null>(null);
  const [wasFocused, setWasFocused] = useState(focused);
  if (wasFocused !== focused) {
    setWasFocused(focused);
    if (!focused && selection) setSelection(null);
  }
  const tabIds = tabs.map((tab) => tab.id);
  const picked = liveTabSelection(selection, tabIds, activeId);
  if (selection && !picked) setSelection(null);
  const pickedIds = picked ? tabIds.filter((id) => picked.ids.has(id)) : [];

  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const place = () => {
      const tab = strip.querySelector<HTMLElement>(
        `[data-spatial-tab-id="${CSS.escape(activeId)}"]`,
      );
      const start = strip.scrollLeft > 1;
      const end = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
      setOverflow((current) =>
        current.start === start && current.end === end ? current : { start, end },
      );
      if (!tab) return setJoin(null);
      const animate = shownRef.current !== null && shownRef.current !== activeId;
      shownRef.current = activeId;
      setJoin((current) =>
        current && current.x === tab.offsetLeft && current.width === tab.offsetWidth
          ? current
          : { x: tab.offsetLeft, width: tab.offsetWidth, animate },
      );
    };
    const observer = new ResizeObserver(place);
    const observeTabs = () => {
      observer.disconnect();
      observer.observe(strip);
      for (const tab of strip.querySelectorAll("[data-spatial-tab-id]")) observer.observe(tab);
      place();
    };
    observeTabs();
    const mutations = new MutationObserver(observeTabs);
    mutations.observe(strip, { childList: true, subtree: true, characterData: true });
    strip.addEventListener("scroll", place, { passive: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
      strip.removeEventListener("scroll", place);
    };
  }, [activeId]);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>(
      `[data-spatial-tab-id="${CSS.escape(activeId)}"]`,
    );
    if (!strip || !tab) return;
    const left = tab.offsetLeft;
    const right = left + tab.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left - 8;
    else if (right > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = right - strip.clientWidth + 8;
  }, [activeId]);

  const mask =
    overflow.start || overflow.end
      ? `linear-gradient(to right, ${overflow.start ? "transparent" : "black"}, black 24px, black calc(100% - 24px), ${overflow.end ? "transparent" : "black"})`
      : undefined;

  return (
    <div
      className={
        variant === "bar"
          ? `relative h-(--workspace-topbar-height) min-h-(--workspace-topbar-height) shrink-0 pr-52 ${TAB_BAR_FILL}`
          : "relative h-full min-w-0 flex-1 self-stretch"
      }
      data-spatial-pane-tab-bar
    >
      <div className="relative h-full min-w-0">
        <div
          ref={stripRef}
          role="tablist"
          aria-label={label}
          className="relative flex h-full items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
          data-spatial-pane-tabs
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.defaultPrevented || !picked) return;
            event.preventDefault();
            event.stopPropagation();
            setSelection(null);
          }}
          onWheel={(event) => {
            const strip = stripRef.current;
            if (!strip || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
            strip.scrollLeft += event.deltaY;
          }}
        >
          {join ? (
            <span
              aria-hidden="true"
              data-pane-join
              className="pointer-events-none absolute bottom-0 left-0 h-[calc(50%+14px)] rounded-t-[10px] bg-background before:absolute before:right-full before:bottom-0 before:size-2.5 before:bg-[radial-gradient(circle_at_0_0,transparent_10px,var(--background)_10.5px)] after:absolute after:bottom-0 after:left-full after:size-2.5 after:bg-[radial-gradient(circle_at_100%_0,transparent_10px,var(--background)_10.5px)]"
              style={{
                width: join.width,
                transform: `translateX(${join.x}px)`,
                transition: join.animate
                  ? `transform ${JOIN_MOTION_MS}ms ease-out, width ${JOIN_MOTION_MS}ms ease-out`
                  : "none",
              }}
            />
          ) : null}
          {tabs.map((tab) => {
            const selected = tab.id === activeId;
            const isPicked = picked?.ids.has(tab.id) === true;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                title={tab.tooltip ?? tab.title}
                data-spatial-tab-id={tab.id}
                data-picked={isPicked && !selected ? "" : undefined}
                className="group/tab relative inline-flex h-7 max-w-80 min-w-0 shrink-0 cursor-default items-center gap-1.5 rounded-lg pr-1 pl-2.5 text-[13px] text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-selected:text-foreground data-picked:text-foreground"
                onPointerDown={(event) => {
                  if (event.button === 0) onDragStart?.(tab.id, event);
                }}
                onClick={(event) => {
                  if (event.shiftKey) {
                    setSelection(extendTabs(picked, tabIds, activeId, tab.id));
                    return;
                  }
                  if (isTabToggleClick(event)) {
                    setSelection(toggleTab(picked, tabIds, activeId, tab.id));
                    return;
                  }
                  if (selection) setSelection(null);
                  if (!selected) onSelect(tab.id);
                }}
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  onClose(tab.id);
                }}
                onContextMenu={
                  onMenu
                    ? (event) => {
                        event.preventDefault();
                        onMenu(tab.id, event, pickedIds);
                      }
                    : undefined
                }
                onKeyDown={(event) => {
                  if (onMenu) openContextMenuFromKeyboard(event);
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(tab.id);
                  }
                }}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 bottom-0 -z-0 rounded-lg opacity-0 group-hover/tab:opacity-100 group-aria-selected/tab:opacity-0 bg-foreground/[0.05] group-data-picked/tab:bg-foreground/[0.1] group-data-picked/tab:opacity-100"
                />
                {tab.icon ? (
                  <span className="relative flex size-3.5 shrink-0">{tab.icon}</span>
                ) : null}
                <span
                  className={
                    selected
                      ? "relative max-w-68 min-w-0 truncate"
                      : "relative max-w-40 min-w-0 truncate"
                  }
                >
                  {tab.title}
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`Close ${tab.title}`}
                  className="relative flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover/tab:opacity-100 group-aria-selected/tab:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose(tab.id);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    width="10"
                    height="10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  >
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
        {overflow.start ? <StripScrollButton side="start" strip={stripRef} /> : null}
        {overflow.end ? <StripScrollButton side="end" strip={stripRef} /> : null}
      </div>
    </div>
  );
}
