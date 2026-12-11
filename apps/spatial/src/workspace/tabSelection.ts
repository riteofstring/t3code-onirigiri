import { isMacPlatform } from "@t3tools/web/src/lib/utils";

export interface TabSelection {
  readonly activeId: string;
  readonly anchorId: string;
  readonly baseIds: ReadonlySet<string>;
  readonly ids: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

export function isTabToggleClick(event: {
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
}): boolean {
  if (event.altKey) return false;
  return isMacPlatform(navigator.platform)
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

export function liveTabSelection(
  selection: TabSelection | null,
  tabIds: readonly string[],
  activeId: string,
): TabSelection | null {
  if (!selection || selection.activeId !== activeId) return null;
  for (const id of selection.ids) if (!tabIds.includes(id)) return null;
  return selection;
}

function settle(
  activeId: string,
  anchorId: string,
  baseIds: ReadonlySet<string>,
  ids: ReadonlySet<string>,
): TabSelection | null {
  return ids.size < 2 ? null : { activeId, anchorId, baseIds, ids };
}

export function toggleTab(
  current: TabSelection | null,
  tabIds: readonly string[],
  activeId: string,
  tabId: string,
): TabSelection | null {
  const ids = new Set(current ? current.ids : [activeId]);
  let anchorId = current ? current.anchorId : activeId;
  if (ids.has(tabId)) {
    ids.delete(tabId);
    if (anchorId === tabId)
      anchorId = ids.has(activeId) ? activeId : (tabIds.find((id) => ids.has(id)) ?? activeId);
  } else {
    ids.add(tabId);
    anchorId = tabId;
  }
  return settle(activeId, anchorId, ids, ids);
}

export function extendTabs(
  current: TabSelection | null,
  tabIds: readonly string[],
  activeId: string,
  tabId: string,
): TabSelection | null {
  const anchorId = current?.anchorId ?? activeId;
  const baseIds = current?.baseIds ?? NONE;
  const from = tabIds.indexOf(anchorId);
  const to = tabIds.indexOf(tabId);
  if (from === -1 || to === -1) return current;
  const ids = new Set(baseIds);
  for (const id of tabIds.slice(Math.min(from, to), Math.max(from, to) + 1)) ids.add(id);
  return settle(activeId, anchorId, baseIds, ids);
}
