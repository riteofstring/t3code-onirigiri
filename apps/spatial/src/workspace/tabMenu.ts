import { mSource, msg } from "gt-react";
import type { ContextMenuItem } from "@t3tools/contracts";

export type TabMenuAction =
  | "split-down"
  | "split-left"
  | "split-right"
  | "new-column"
  | "copy"
  | "close"
  | "close-selected"
  | "close-others";

export interface TabMenuSource {
  readonly kind: "chat" | "tool";
  readonly tabId: string;
  readonly paneId: string;
  readonly tabIds: readonly string[];
  readonly copyText: string | null;
  readonly selectedIds: readonly string[];
}

export function tabMenuItems(
  source: TabMenuSource,
  groupColumns = false,
  splitRoom: { readonly horizontal: boolean; readonly vertical: boolean } = {
    horizontal: true,
    vertical: true,
  },
): ContextMenuItem<TabMenuAction>[] {
  const items: ContextMenuItem<TabMenuAction>[] = [];
  const siblings = source.tabIds.length > 1;
  if (siblings)
    items.push(
      {
        id: "split-down",
        label: "Split down",
        icon: "panel-bottom",
        ...(splitRoom.vertical ? {} : { disabled: true }),
      },
      {
        id: "split-left",
        label: "Split left",
        icon: "panel-left",
        ...(splitRoom.horizontal ? {} : { disabled: true }),
      },
      {
        id: "split-right",
        label: "Split right",
        icon: "panel-right",
        ...(splitRoom.horizontal ? {} : { disabled: true }),
      },
      {
        id: "new-column",
        label: groupColumns ? "Detach within group" : "Move to a new column",
        ...(groupColumns ? {} : { icon: "columns-2" as const }),
      },
    );
  if (source.copyText)
    items.push({
      id: "copy",
      ...(source.kind === "chat"
        ? { label: mSource(msg`Copy link`), icon: "link" }
        : { label: mSource(msg`Copy path`), icon: "copy" }),
      separatorBefore: items.length > 0,
    });
  const closesSelection =
    source.selectedIds.length > 1 && source.selectedIds.includes(source.tabId);
  items.push({
    id: closesSelection ? "close-selected" : "close",
    label: closesSelection ? "Close selected tabs" : "Close",
    icon: "x",
    separatorBefore: items.length > 0 && !source.copyText,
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
