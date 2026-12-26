export type WorkspaceCommand =
  | "newPane"
  | "newPaneBelow"
  | "pullLeft"
  | "pullRight"
  | "cycleColumnWidth"
  | "toggleRippleDelete"
  | "toggleCenter"
  | "nextTab"
  | "previousTab"
  | "closeTab"
  | "reopenTab"
  | "newChatTab"
  | "tabIntoLeft"
  | "tabIntoRight";

const OPTION_COMMANDS: Readonly<Record<string, WorkspaceCommand>> = {
  KeyN: "newPane",
  BracketLeft: "pullLeft",
  BracketRight: "pullRight",
  KeyR: "cycleColumnWidth",
  KeyC: "toggleCenter",
  KeyW: "closeTab",
  KeyT: "newChatTab",
};

const SHIFT_OPTION_COMMANDS: Readonly<Record<string, WorkspaceCommand>> = {
  KeyN: "newPaneBelow",
  KeyR: "toggleRippleDelete",
  KeyT: "reopenTab",
  BracketLeft: "tabIntoLeft",
  BracketRight: "tabIntoRight",
};

export interface WorkspaceCommandKey {
  readonly code: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

export function workspaceCommandForKey(event: WorkspaceCommandKey): WorkspaceCommand | null {
  if (event.metaKey) return null;
  if (event.ctrlKey && !event.altKey && event.code === "Tab")
    return event.shiftKey ? "previousTab" : "nextTab";
  if (!event.altKey || event.ctrlKey) return null;
  return (event.shiftKey ? SHIFT_OPTION_COMMANDS : OPTION_COMMANDS)[event.code] ?? null;
}

const binding = (key: string, modifiers: { shift?: boolean; control?: boolean } = {}) => ({
  altKey: !modifiers.control,
  ctrlKey: modifiers.control === true,
  key,
  metaKey: false,
  shiftKey: modifiers.shift === true,
});

export const WORKSPACE_COMMAND_SHORTCUTS = [
  { label: "New pane", binding: binding("n") },
  { label: "New pane below, as a split", binding: binding("n", { shift: true }) },
  {
    label: "Pull a pane into the column on the left, or out of its column",
    binding: binding("["),
  },
  {
    label: "Pull a pane into the column on the right, or out of its column",
    binding: binding("]"),
  },
  { label: "Cycle column width", detail: "A third, half, two thirds, full", binding: binding("r") },
  { label: "Toggle ripple delete when closing panes", binding: binding("r", { shift: true }) },
  { label: "Center the focused pane, or keep it at the left", binding: binding("c") },
  { label: "Next tab in the pane", binding: binding("Tab", { control: true }) },
  {
    label: "Previous tab in the pane",
    binding: binding("Tab", { control: true, shift: true }),
  },
  { label: "New chat tab in the pane", binding: binding("t") },
  {
    label: "Move the chat into the pane on the left as a tab",
    binding: binding("[", { shift: true }),
  },
  {
    label: "Move the chat into the pane on the right as a tab",
    binding: binding("]", { shift: true }),
  },
  { label: "Close the tab", binding: binding("w") },
  { label: "Reopen the last closed tab", binding: binding("t", { shift: true }) },
] as const;
