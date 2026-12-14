// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { appAtomRegistry } from "@t3tools/web/src/rpc/atomRegistry";
import { environmentThreadStateAtom } from "@t3tools/web/src/state/threads";
import { OverviewChat } from "./OverviewChat";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";

import { ThreadCard } from "./ThreadCard";

vi.mock("@t3tools/web/src/state/entities", () => ({
  useThreadShell: () => ({
    projectId: "p1",
    title: "Fix the release",
    branch: "release/cleanup",
    updatedAt: "2026-11-09T00:00:00.000Z",
    runtime: { status: "running" },
    hasPendingApprovals: false,
    hasPendingUserInput: false,
  }),
  useThreadProjection: (ref: unknown) =>
    ref
      ? { projection: { messages: [{ id: "1", role: "assistant", text: "Last response" }] } }
      : null,
  useProject: () => ({ title: "Onirigiri" }),
}));
vi.mock("@t3tools/web/src/components/ProjectFavicon", () => ({
  ProjectFavicon: () => <img alt="Project icon" />,
}));
vi.mock("@t3tools/web/src/components/paneKindIcon", () => ({
  PaneKindIcon: ({ kind }: { kind: string }) => <i data-pane-kind={kind} />,
}));
vi.mock("@t3tools/web/src/state/threads", async () => {
  const { Atom } = await import("effect/reactivity");
  const cached = Atom.make(1);
  const cold = Atom.make(2);
  return {
    environmentThreadStateAtom: (_env: string, id: string) => (id === "cached" ? cached : cold),
  };
});

const render = (variant: "title" | "summary") =>
  renderToStaticMarkup(
    <ThreadCard environmentId={"e" as never} threadId={"t" as never} variant={variant} />,
  );
const text = (markup: string) => markup.replace(/<[^>]*>/g, "");

it("shows only the icon, project and thread title in the title variant", () => {
  const markup = render("title");
  expect(markup).toContain('data-pane-kind="chat"');
  expect(markup).toContain('alt="Project icon"');
  expect(text(markup)).toBe("OnirigiriFix the release");
  expect(markup).not.toContain("lucide-loader-circle");
});

it("shows status and branch without a spinner in the fallback summary", () => {
  const markup = render("summary");
  expect(text(markup)).toContain("Working");
  expect(text(markup)).toContain("release/cleanup");
  expect(text(markup)).toContain("Updated");
  expect(markup).not.toContain("lucide-loader-circle");
});

it.each([true, false])(
  "keeps cached messages on mount and through a return pan, overview %s",
  async (overview) => {
    const thread = { environmentId: "e" as never, threadId: "cached" as never };
    const release = appAtomRegistry.mount(
      environmentThreadStateAtom(thread.environmentId, thread.threadId),
    );
    let notify!: (entries: { isIntersecting: boolean }[]) => void;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof notify) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const host = document.createElement("div");
    const root = createRoot(host);
    try {
      expect(
        renderToStaticMarkup(<OverviewChat {...thread} threadId={"cold" as never} />),
      ).not.toContain("Last response");
      await act(() => root.render(<OverviewChat {...thread} overview={overview} />));
      expect(host.textContent).toContain("Last response");
      for (const isIntersecting of [false, true]) {
        await act(() => notify([{ isIntersecting }]));
        expect(host.textContent).toContain("Last response");
      }
    } finally {
      await act(() => root.unmount());
      release();
      vi.unstubAllGlobals();
    }
  },
);
