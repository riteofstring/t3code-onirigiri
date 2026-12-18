import { useVisibleThreadShells } from "@t3tools/web/src/state/entities";
import { memo, useMemo } from "react";

import { isElectron } from "@t3tools/web/src/env";

import type { ChatTabGroup } from "./chatTabs";
import { threadLink, type TabMenuSource } from "./tabMenu";
import type { TabDragSource } from "./tabDrag";
import { threadPaneId } from "./useWorkspacePanes";
import { WorkspaceTabStrip } from "./WorkspaceTabStrip";

export const ChatTabBar = memo(function ChatTabBar({
  group,
  paneId,
  onSelect,
  onClose,
  onDragStart,
  onMenu,
  focused,
}: {
  group: ChatTabGroup;
  paneId: string;
  onSelect: (paneId: string) => void;
  onClose: (paneId: string) => void;
  onDragStart: (source: TabDragSource, event: React.PointerEvent<HTMLElement>) => void;
  onMenu: (source: TabMenuSource, event: React.MouseEvent<HTMLElement>) => void;
  focused: boolean;
}) {
  const threads = useVisibleThreadShells();
  const tabs = useMemo(() => {
    const byPane = new Map<string, (typeof threads)[number]>(
      threads.map((thread) => [threadPaneId(thread.environmentId, thread.id), thread]),
    );
    return group.tabs.map((tab) => {
      const thread = byPane.get(tab.id);
      return { id: tab.id, title: thread?.title ?? "New thread", thread };
    });
  }, [group, threads]);
  return (
    <WorkspaceTabStrip
      label="Chat tabs"
      tabs={tabs}
      activeId={paneId}
      onSelect={onSelect}
      onClose={onClose}
      focused={focused}
      onMenu={(id, event, selectedIds) => {
        const thread = tabs.find((tab) => tab.id === id)?.thread;
        onMenu(
          {
            kind: "chat",
            tabId: id,
            paneId,
            tabIds: tabs.map((tab) => tab.id),
            copyText: thread ? threadLink(thread.environmentId, thread.id, isElectron) : null,
            selectedIds,
          },
          event,
        );
      }}
      onDragStart={(id, event) =>
        onDragStart(
          {
            kind: "chat",
            tabId: id,
            paneId,
            title: tabs.find((tab) => tab.id === id)?.title ?? "Chat",
            tabCount: tabs.length,
          },
          event,
        )
      }
    />
  );
});
