// @vitest-environment jsdom
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

import { ChatPaneStandIn } from "./ChatPaneStandIn";

vi.mock("@t3tools/web/src/state/entities", () => ({
  useThreadShell: ({ threadId }: { threadId: string }) =>
    threadId === "known" ? { title: "Fix the login bug", projectId: "p" } : null,
  useProject: (ref: { projectId: string } | null) => (ref ? { title: "Webapp" } : null),
}));
vi.mock("@t3tools/web/src/components/ProjectFavicon", () => ({ ProjectFavicon: () => null }));

it("names the chat and its project in an inert header before the chat loads", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (threadId: string) =>
    act(() =>
      root.render(
        <ChatPaneStandIn environmentId={"e" as EnvironmentId} threadId={threadId as ThreadId} />,
      ),
    );
  await render("known");
  const standIn = host.querySelector("[data-spatial-chat-stand-in]")!;
  expect(standIn.hasAttribute("inert")).toBe(true);
  expect(standIn.querySelector("header")!.textContent).toBe("Webapp/Fix the login bug");
  await render("unknown");
  expect(host.querySelector("header")!.textContent).toBe("New thread");
  await act(() => root.unmount());
});
