import { create } from "zustand";

interface WorkspaceFocusedThreadStore {
  sidebarThreadKeys: readonly string[];
  setSidebarThreadKeys: (keys: readonly string[]) => void;
  focusedThreadKey: string | null;
  setFocusedThreadKey: (threadKey: string | null) => void;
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
  focusedThreadKey: null,
  setFocusedThreadKey: (threadKey) =>
    set((state) =>
      state.focusedThreadKey === threadKey ? state : { focusedThreadKey: threadKey },
    ),
}));
