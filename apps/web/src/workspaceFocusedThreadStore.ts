import { create } from "zustand";

interface WorkspaceFocusedThreadStore {
  sidebarThreadKeys: readonly string[];
  setSidebarThreadKeys: (keys: readonly string[]) => void;
  overviewRowKey: string | null | undefined;
  setOverviewRowKey: (key: string | null | undefined) => void;
  focusedThreadKey: string | null | undefined;
  setFocusedThreadKey: (threadKey: string | null | undefined) => void;
}

export const useWorkspaceFocusedThreadStore = create<WorkspaceFocusedThreadStore>((set) => ({
  sidebarThreadKeys: [],
  setSidebarThreadKeys: (keys) =>
    set((state) =>
      state.sidebarThreadKeys.length === keys.length &&
      keys.every((key, i) => key === state.sidebarThreadKeys[i])
        ? state
        : { sidebarThreadKeys: keys },
    ),
  overviewRowKey: undefined,
  setOverviewRowKey: (key) =>
    set((state) => (state.overviewRowKey === key ? state : { overviewRowKey: key })),
  focusedThreadKey: undefined,
  setFocusedThreadKey: (threadKey) =>
    set((state) =>
      state.focusedThreadKey === threadKey ? state : { focusedThreadKey: threadKey },
    ),
}));

function revealOverviewRow(row: HTMLElement | null) {
  if (!row) return;
  const frame = requestAnimationFrame(() => row.scrollIntoView({ block: "nearest" }));
  return () => cancelAnimationFrame(frame);
}

export function useWorkspaceRowHighlight(rowKey: string, active: boolean) {
  const selected = useWorkspaceFocusedThreadStore((state) => {
    if (state.overviewRowKey !== undefined)
      return state.overviewRowKey === rowKey ? "overview" : false;
    return state.focusedThreadKey === undefined ? active : state.focusedThreadKey === rowKey;
  });
  return {
    isCurrent: Boolean(selected),
    overviewRef: selected === "overview" ? revealOverviewRow : undefined,
  };
}
