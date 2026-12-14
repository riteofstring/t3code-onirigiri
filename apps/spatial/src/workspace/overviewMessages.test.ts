import { expect, it } from "vite-plus/test";
import { overviewMessages } from "./overviewMessages";

it("keeps the latest readable exchange even after a run of tool events", () => {
  const chat = ["first", "second", "third", "fourth", "fifth"].map((text, index) => ({
    role: index % 2 ? "user" : "assistant",
    text,
  }));
  expect(
    overviewMessages([
      ...chat,
      ...Array.from({ length: 5 }, () => ({ role: "tool", text: "log" })),
      { role: "assistant", text: "  " },
    ]),
  ).toEqual(chat.slice(1));
});

it("leaves an empty or non-conversational thread to the title card", () => {
  expect(overviewMessages([])).toEqual([]);
  expect(overviewMessages([{ role: "system", text: "metadata" }])).toEqual([]);
});
