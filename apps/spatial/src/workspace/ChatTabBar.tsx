import { useThreadShells } from "@t3tools/web/src/state/entities";
import { memo, useMemo } from "react";

import type { ChatTabGroup } from "./chatTabs";
import type { TabDragSource } from "./tabDrag";
import { threadPaneId } from "./useWorkspacePanes";
import { WorkspaceTabStrip } from "./WorkspaceTabStrip";

export const ChatTabBar = memo(function ChatTabBar({
  group,
  paneId,
  onSelect,
  onClose,
  onDragStart,
}: {
  group: ChatTabGroup;
  paneId: string;
  onSelect: (paneId: string) => void;
  onClose: (paneId: string) => void;
  onDragStart: (source: TabDragSource, event: React.PointerEvent<HTMLElement>) => void;
}) {
  const threads = useThreadShells();
  const tabs = useMemo(() => {
    const titles = new Map(
      threads.map((thread) => [threadPaneId(thread.environmentId, thread.id), thread.title]),
    );
    return group.tabs.map((tab) => ({ id: tab.id, title: titles.get(tab.id) ?? "New thread" }));
  }, [group, threads]);
  return (
    <WorkspaceTabStrip
      label="Chat tabs"
      tabs={tabs}
      activeId={paneId}
      onSelect={onSelect}
      onClose={onClose}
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
