import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useThreadProjection, useThreadShell } from "@t3tools/web/src/state/entities";
import { useEffect, useRef, useState } from "react";
import { overviewMessages } from "./overviewMessages";
import { ThreadCard } from "./ThreadCard";

export function OverviewChat(thread: { environmentId: EnvironmentId; threadId: ThreadId }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? false),
      {
        root: element.closest('[data-onirigiri-slot="stage"]'),
        rootMargin: "120px",
      },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const shell = useThreadShell(thread);
  const detail = useThreadProjection(visible ? thread : null);
  const messages = overviewMessages(detail?.projection.messages ?? []);
  return (
    <div
      ref={host}
      inert
      className="flex h-full w-full flex-col overflow-hidden bg-background text-left text-foreground"
    >
      {messages.length ? (
        <>
          <div className="truncate border-b border-border px-5 py-3 text-base font-medium">
            {shell?.title}
          </div>
          <div
            data-overview-messages=""
            className="flex min-h-0 flex-1 flex-col justify-end gap-5 overflow-hidden px-[7%] py-6 text-base leading-relaxed whitespace-pre-wrap wrap-anywhere"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === "user"
                    ? "max-w-[85%] shrink-0 self-end rounded-xl bg-muted px-4 py-2"
                    : "shrink-0"
                }
              >
                {message.text.slice(-2000)}
              </div>
            ))}
            <div className="flex-1" />
          </div>
        </>
      ) : (
        <ThreadCard {...thread} variant="title" />
      )}
    </div>
  );
}
