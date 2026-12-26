import { expect, it } from "vite-plus/test";

import { workspaceCommandForKey } from "./workspaceCommands";

const press = (
  code: string,
  modifiers: Partial<Record<"alt" | "ctrl" | "meta" | "shift", boolean>>,
) =>
  workspaceCommandForKey({
    code,
    altKey: modifiers.alt === true,
    ctrlKey: modifiers.ctrl === true,
    metaKey: modifiers.meta === true,
    shiftKey: modifiers.shift === true,
  });

it("maps Option chords by physical key, so macOS Option characters still match", () => {
  expect(press("KeyN", { alt: true })).toBe("newPane");
  expect(press("KeyN", { alt: true, shift: true })).toBe("newPaneBelow");
  expect(press("BracketLeft", { alt: true })).toBe("pullLeft");
  expect(press("BracketRight", { alt: true })).toBe("pullRight");
  expect(press("KeyR", { alt: true })).toBe("cycleColumnWidth");
  expect(press("KeyR", { alt: true, shift: true })).toBe("toggleRippleDelete");
  expect(press("KeyC", { alt: true })).toBe("toggleCenter");
  expect(press("KeyW", { alt: true })).toBe("closeTab");
  expect(press("KeyT", { alt: true, shift: true })).toBe("reopenTab");
  expect(press("KeyT", { alt: true })).toBe("newChatTab");
  expect(press("BracketLeft", { alt: true, shift: true })).toBe("tabIntoLeft");
  expect(press("BracketRight", { alt: true, shift: true })).toBe("tabIntoRight");
  expect(press("Tab", { ctrl: true })).toBe("nextTab");
  expect(press("Tab", { ctrl: true, shift: true })).toBe("previousTab");
});

it("leaves T3's Command and Control+Option chords and unmodified keys alone", () => {
  expect(press("KeyN", { alt: true, meta: true })).toBeNull();
  expect(press("KeyN", { alt: true, ctrl: true })).toBeNull();
  expect(press("KeyN", {})).toBeNull();
  expect(press("Tab", { ctrl: true, alt: true })).toBeNull();
  expect(press("Tab", { ctrl: true, meta: true })).toBeNull();
});
