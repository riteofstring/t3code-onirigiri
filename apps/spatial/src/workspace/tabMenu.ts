import type { ContextMenuItem } from "@t3tools/contracts";

export type TabMenuAction =
  | "split-down"
  | "new-column"
  | "copy-link"
  | "close"
  | "close-selected"
  | "close-others";

export interface TabMenuSource {
  readonly kind: "chat" | "tool";
  readonly tabId: string;
  readonly paneId: string;
  readonly tabIds: readonly string[];
  readonly link: string | null;
  readonly selectedIds: readonly string[];
}

export function tabMenuItems(source: TabMenuSource): ContextMenuItem<TabMenuAction>[] {
  const items: ContextMenuItem<TabMenuAction>[] = [];
  const siblings = source.tabIds.length > 1;
  if (siblings)
    items.push(
      { id: "split-down", label: "Split down", icon: "panel-bottom" },
      { id: "new-column", label: "Move to a new column", icon: "columns-2" },
    );
  if (source.link)
    items.push({
      id: "copy-link",
      label: "Copy link",
      icon: "link",
      separatorBefore: items.length > 0,
    });
  const closesSelection =
    source.selectedIds.length > 1 && source.selectedIds.includes(source.tabId);
  items.push({
    id: closesSelection ? "close-selected" : "close",
    label: closesSelection ? "Close selected tabs" : "Close",
    icon: "x",
    separatorBefore: items.length > 0 && !source.link,
  });
  if (siblings) items.push({ id: "close-others", label: "Close others", icon: "copy-x" });
  return items;
}

export function threadLink(environmentId: string, threadId: string, desktop: boolean): string {
  const path = `/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
  return desktop
    ? `${window.location.origin}${window.location.pathname}#${path}`
    : `${window.location.origin}${path}`;
}
