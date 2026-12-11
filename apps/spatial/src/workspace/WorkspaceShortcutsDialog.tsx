import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@t3tools/web/src/components/ui/dialog";
import { Kbd, KbdGroup } from "@t3tools/web/src/components/ui/kbd";
import {
  formatOnirigiriShortcut,
  getOnirigiriShortcutBindings,
  type OnirigiriShortcutBinding,
  type OnirigiriShortcutBindings,
} from "@riteofstring/onirigiri";

import { WORKSPACE_COMMAND_SHORTCUTS } from "./workspaceCommands";

export interface WorkspaceShortcut {
  readonly label: string;
  readonly detail?: string;
  readonly keys: readonly string[];
  readonly binding: OnirigiriShortcutBinding;
  readonly arrows?: boolean;
}

export function shortcutKeys(binding: OnirigiriShortcutBinding, arrows = false): readonly string[] {
  const keys = formatOnirigiriShortcut(binding).keys;
  return arrows ? [...keys.slice(0, -1), "Arrows"] : keys;
}

export function workspaceShortcutList(shortcuts: OnirigiriShortcutBindings): WorkspaceShortcut[] {
  const focusBinding = getOnirigiriShortcutBindings("focusLeft", shortcuts).find(
    (binding) => binding.key === "ArrowLeft",
  );
  const moveBinding = getOnirigiriShortcutBindings("movePaneLeft", shortcuts).find(
    (binding) => binding.key === "ArrowLeft",
  );
  const editingFocusBinding = getOnirigiriShortcutBindings("focusLeft", shortcuts).find(
    (binding) => binding.key === "ArrowLeft" && binding.shiftKey,
  );
  const overviewBinding = getOnirigiriShortcutBindings("toggleOverview", shortcuts).find(
    (binding) => binding.whileEditing && !binding.ctrlKey,
  );
  const arrows = (binding: OnirigiriShortcutBinding) => ({
    binding,
    arrows: true,
    keys: shortcutKeys(binding, true),
  });
  return [
    ...(focusBinding
      ? [
          {
            label: "Move between panes",
            detail: "In the composer, at the edge of the text",
            ...arrows(focusBinding),
          },
        ]
      : []),
    ...(editingFocusBinding
      ? [
          {
            label: "Move between panes while typing",
            detail: "With no text selected",
            ...arrows(editingFocusBinding),
          },
        ]
      : []),
    ...(moveBinding ? [{ label: "Move the focused pane", ...arrows(moveBinding) }] : []),
    ...(overviewBinding
      ? [{ label: "Overview", binding: overviewBinding, keys: shortcutKeys(overviewBinding) }]
      : []),
    ...WORKSPACE_COMMAND_SHORTCUTS.map((shortcut) => ({
      ...shortcut,
      keys: shortcutKeys(shortcut.binding),
    })),
  ];
}

export function WorkspaceShortcutsDialog({
  open,
  onOpenChange,
  shortcuts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcuts: readonly WorkspaceShortcut[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Moving around the Onirigiri workspace.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <dl className="grid gap-3 text-sm">
            {shortcuts.map((shortcut) => (
              <div key={shortcut.label} className="flex items-start justify-between gap-4">
                <dt>
                  {shortcut.label}
                  {shortcut.detail ? (
                    <span className="block text-muted-foreground text-xs">{shortcut.detail}</span>
                  ) : null}
                </dt>
                <dd className="shrink-0">
                  <KbdGroup>
                    {shortcut.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </KbdGroup>
                </dd>
              </div>
            ))}
          </dl>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
