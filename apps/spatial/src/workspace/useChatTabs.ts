import { useCallback, useMemo, useRef, useState } from "react";

import {
  chainSwaps,
  parkedChatIds,
  readChatTabGroups,
  type ChatTabChange,
  type ChatTabGroups,
  type ChatTabSwap,
} from "./chatTabs";

const STORAGE_KEY = "onirigiri-t3:chat-tabs";

function readStored(): ChatTabGroups {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? readChatTabGroups(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeStored(groups: ChatTabGroups) {
  try {
    if (groups.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
  } catch {}
}

export function useChatTabs() {
  const [groups, setGroups] = useState(readStored);
  const groupsRef = useRef(groups);
  const swapsRef = useRef<ChatTabSwap[]>([]);
  const [arrivals, setArrivals] = useState<ReadonlySet<string>>(() => new Set());
  const apply = useCallback((change: (groups: ChatTabGroups) => ChatTabChange) => {
    const next = change(groupsRef.current);
    if (next.groups === groupsRef.current && next.swaps.length === 0) return next;
    groupsRef.current = next.groups;
    swapsRef.current = chainSwaps(swapsRef.current, next.swaps);
    if (next.swaps.length > 0) setArrivals(new Set(swapsRef.current.map((swap) => swap.to)));
    writeStored(next.groups);
    setGroups(next.groups);
    return next;
  }, []);
  const takeSwaps = useCallback(() => {
    const swaps = swapsRef.current;
    swapsRef.current = [];
    return swaps;
  }, []);
  const dropSwapsTo = useCallback((closed: (paneId: string) => boolean) => {
    swapsRef.current = swapsRef.current.filter((swap) => !closed(swap.to));
  }, []);
  const parked = useMemo(() => parkedChatIds(groups), [groups]);
  return { groups, groupsRef, parked, arrivals, apply, takeSwaps, dropSwapsTo };
}
