import {
  closeTab,
  moveTab,
  selectTab,
  stepTab,
  type PaneTab,
  type PaneTabs,
} from "@riteofstring/onirigiri-t3";

export type ChatTabGroup = PaneTabs<PaneTab> & { readonly hostId: string };
export type ChatTabGroups = readonly ChatTabGroup[];

export interface ChatTabSwap {
  readonly from: string;
  readonly to: string;
}

export interface ChatTabChange {
  readonly groups: ChatTabGroups;
  readonly swaps: readonly ChatTabSwap[];
}

const unchanged = (groups: ChatTabGroups): ChatTabChange => ({ groups, swaps: [] });

export function chainSwaps(
  queued: readonly ChatTabSwap[],
  added: readonly ChatTabSwap[],
): ChatTabSwap[] {
  const swaps = [...queued];
  for (const swap of added) {
    const earlier = swaps.findIndex((entry) => entry.to === swap.from);
    if (earlier === -1) swaps.push(swap);
    else if (swaps[earlier]!.from === swap.to) swaps.splice(earlier, 1);
    else swaps[earlier] = { from: swaps[earlier]!.from, to: swap.to };
  }
  return swaps;
}

export function chatTabGroupOf(groups: ChatTabGroups, paneId: string): ChatTabGroup | null {
  return groups.find((group) => group.tabs.some((tab) => tab.id === paneId)) ?? null;
}

export function parkedChatIds(groups: ChatTabGroups): ReadonlySet<string> {
  return new Set(
    groups.flatMap((group) =>
      group.tabs.filter((tab) => tab.id !== group.activeId).map((tab) => tab.id),
    ),
  );
}

function replaceGroup(
  groups: ChatTabGroups,
  group: ChatTabGroup,
  next: PaneTabs<PaneTab> | null,
): ChatTabGroups {
  if (!next || next.tabs.length < 2) return groups.filter((candidate) => candidate !== group);
  const hostId = next.tabs.some((tab) => tab.id === group.hostId) ? group.hostId : next.activeId;
  return groups.map((candidate) => (candidate === group ? { ...next, hostId } : candidate));
}

export function detachChat(groups: ChatTabGroups, paneId: string): ChatTabChange {
  const group = chatTabGroupOf(groups, paneId);
  if (!group) return unchanged(groups);
  const next = closeTab(group, paneId);
  const swaps = next && group.activeId === paneId ? [{ from: paneId, to: next.activeId }] : [];
  return { groups: replaceGroup(groups, group, next), swaps };
}

export function joinChat(
  groups: ChatTabGroups,
  hostPaneId: string,
  paneId: string,
  index?: number,
): ChatTabChange {
  if (hostPaneId === paneId) return unchanged(groups);
  const detached = detachChat(groups, paneId);
  const host = chatTabGroupOf(detached.groups, hostPaneId);
  const shownId = host?.activeId ?? hostPaneId;
  const tabs = host ? [...host.tabs] : [{ id: hostPaneId }];
  const at =
    index === undefined
      ? tabs.findIndex((tab) => tab.id === shownId) + 1
      : Math.max(0, Math.min(tabs.length, Math.trunc(index)));
  tabs.splice(at, 0, { id: paneId });
  const next: ChatTabGroup = { tabs, activeId: paneId, hostId: host?.hostId ?? hostPaneId };
  const joined = host ? replaceGroup(detached.groups, host, next) : [...detached.groups, next];
  return {
    groups: joined,
    swaps: [...detached.swaps, { from: shownId, to: paneId }],
  };
}

export function selectChatTab(groups: ChatTabGroups, paneId: string): ChatTabChange {
  const group = chatTabGroupOf(groups, paneId);
  if (!group || group.activeId === paneId) return unchanged(groups);
  return {
    groups: replaceGroup(groups, group, selectTab(group, paneId)),
    swaps: [{ from: group.activeId, to: paneId }],
  };
}

export function stepChatTab(groups: ChatTabGroups, paneId: string, delta: 1 | -1): ChatTabChange {
  const group = chatTabGroupOf(groups, paneId);
  if (!group) return unchanged(groups);
  const next = stepTab(group, delta);
  if (next.activeId === group.activeId) return unchanged(groups);
  return {
    groups: replaceGroup(groups, group, next),
    swaps: [{ from: group.activeId, to: next.activeId }],
  };
}

export function moveChatTab(groups: ChatTabGroups, paneId: string, index: number): ChatTabGroups {
  const group = chatTabGroupOf(groups, paneId);
  return group ? replaceGroup(groups, group, moveTab(group, paneId, index)) : groups;
}

export function pruneChatTabs(groups: ChatTabGroups, known: ReadonlySet<string>): ChatTabChange {
  let change = unchanged(groups);
  for (const group of groups)
    for (const tab of group.tabs)
      if (!known.has(tab.id)) {
        const next = detachChat(change.groups, tab.id);
        change = { groups: next.groups, swaps: chainSwaps(change.swaps, next.swaps) };
      }
  return change;
}

export function readChatTabGroups(value: unknown): ChatTabGroups {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry): ChatTabGroup[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const { tabs, activeId, hostId } = entry as {
      tabs?: unknown;
      activeId?: unknown;
      hostId?: unknown;
    };
    if (!Array.isArray(tabs) || typeof activeId !== "string") return [];
    const localSeen = new Set<string>();
    const ids = tabs.flatMap((tab) => {
      if (
        typeof tab !== "object" ||
        tab === null ||
        typeof (tab as { id?: unknown }).id !== "string"
      )
        return [];
      const id = (tab as { id: string }).id;
      if (seen.has(id) || localSeen.has(id)) return [];
      localSeen.add(id);
      return [id];
    });
    if (ids.length < 2) return [];
    for (const id of ids) seen.add(id);
    const memberId = (id: unknown) => (typeof id === "string" && ids.includes(id) ? id : ids[0]!);
    return [
      {
        tabs: ids.map((id) => ({ id })),
        activeId: memberId(activeId),
        hostId: memberId(hostId),
      },
    ];
  });
}
