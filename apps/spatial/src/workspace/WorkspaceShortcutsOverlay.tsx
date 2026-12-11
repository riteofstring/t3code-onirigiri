import type { OnirigiriShortcutBindings } from "@riteofstring/onirigiri";
import { Kbd, KbdGroup } from "@t3tools/web/src/components/ui/kbd";
import { isMacPlatform } from "@t3tools/web/src/lib/utils";
import { useEffect, useMemo, useState } from "react";

import { shortcutKeys, workspaceShortcutList } from "./WorkspaceShortcutsDialog";

export const SHORTCUT_HOLD_MS = 500;
const MODAL_OPEN = "dialog[open], [role='dialog'][aria-modal='true']";

export function useOptionHold(enabled: boolean): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    let visible = false;
    const hide = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (!visible) return;
      visible = false;
      setShown(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Alt") {
        if (held || event.repeat) return;
        held = true;
        if (event.ctrlKey || event.metaKey) return;
        timer = setTimeout(() => {
          timer = null;
          if (document.querySelector(MODAL_OPEN)) return;
          visible = true;
          setShown(true);
        }, SHORTCUT_HOLD_MS);
        return;
      }
      if (event.key !== "Shift") hide();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== "Alt") return;
      held = false;
      hide();
    };
    const reset = () => {
      held = false;
      hide();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("blur", reset);
      if (timer !== null) clearTimeout(timer);
      setShown(false);
    };
  }, [enabled]);
  return shown;
}

function ShortcutsPanel({ shortcuts }: { shortcuts: OnirigiriShortcutBindings }) {
  const rows = useMemo(
    () =>
      workspaceShortcutList(shortcuts)
        .filter(({ binding }) => binding.altKey && !binding.ctrlKey && !binding.metaKey)
        .map((shortcut) => ({
          label: shortcut.label,
          keys: shortcutKeys({ ...shortcut.binding, altKey: false }, shortcut.arrows),
        })),
    [shortcuts],
  );
  const modifier = isMacPlatform(navigator.platform) ? "Option" : "Alt";
  return (
    <div
      role="note"
      aria-label={`${modifier} shortcuts`}
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
      data-spatial-shortcuts-overlay
    >
      <div className="max-h-[70vh] w-full max-w-lg overflow-hidden rounded-xl border bg-popover p-3 text-popover-foreground text-sm shadow-lg/5">
        <div className="mb-2 px-1 font-medium text-muted-foreground text-xs">
          While holding {modifier}
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-1">
          {rows.map((row) => (
            <div key={row.label} className="contents">
              <dt className="min-w-0 truncate">{row.label}</dt>
              <dd>
                <KbdGroup>
                  {row.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </KbdGroup>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function WorkspaceShortcutsOverlay({
  active,
  shortcuts,
}: {
  active: boolean;
  shortcuts: OnirigiriShortcutBindings;
}) {
  return useOptionHold(active) ? <ShortcutsPanel shortcuts={shortcuts} /> : null;
}
