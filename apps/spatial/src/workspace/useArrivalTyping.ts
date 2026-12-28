import type { ComposerHandleRef } from "@t3tools/web/src/composerHandleContext";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { COMPOSER_NAVIGATION } from "./composerNavigation";
import type { createPaneLifecycleStore } from "./paneLifecycle";

export interface UseArrivalTypingOptions {
  active: boolean;
  focused: boolean;
  mounted: boolean;
  editorAttached: boolean;
  interactive: boolean;
  workspaceActive: boolean;
  lifecycle: ReturnType<typeof createPaneLifecycleStore> | null;
  paneComposerRef: ComposerHandleRef;
}

export function useArrivalTyping({
  active,
  focused,
  mounted,
  editorAttached,
  interactive,
  workspaceActive,
  lifecycle,
  paneComposerRef,
}: UseArrivalTypingOptions) {
  const arrivalText = useRef("");
  const focusOnArrival = useRef(false);
  const [composerNavigations, setComposerNavigations] = useState(0);
  const readFocused = useEffectEvent(() => focused);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const editing =
        event.target instanceof Element &&
        event.target.closest('[contenteditable="true"], input, textarea, select');
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.startsWith("Arrow") &&
        !editing
      )
        focusOnArrival.current = true;
      else if (event.key === "Tab" || event.key === "Escape") focusOnArrival.current = false;
    };
    const cancel = () => {
      focusOnArrival.current = false;
    };
    const composerNavigation = () => {
      focusOnArrival.current = true;
      if (readFocused()) setComposerNavigations((count) => count + 1);
    };
    window.addEventListener(COMPOSER_NAVIGATION, composerNavigation);
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", cancel, true);
    return () => {
      window.removeEventListener(COMPOSER_NAVIGATION, composerNavigation);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", cancel, true);
    };
  }, []);

  useEffect(() => {
    if (!lifecycle || !focused || !workspaceActive) return;
    const capture = (event: KeyboardEvent) => {
      if (
        (!focusOnArrival.current &&
          mounted &&
          editorAttached &&
          interactive &&
          paneComposerRef.current) ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest('input, textarea, select, [contenteditable="true"]') &&
          !event.target.closest("[inert]"))
      )
        return;
      if ([...event.key].length === 1) arrivalText.current += event.key;
      else if (event.key === "Enter" && arrivalText.current) arrivalText.current += "\n";
      else if (event.key === "Backspace" && arrivalText.current)
        arrivalText.current = [...arrivalText.current].slice(0, -1).join("");
      else return;
      focusOnArrival.current = true;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (active && paneComposerRef.current?.insertTextAtEnd(arrivalText.current)) {
        arrivalText.current = "";
        focusOnArrival.current = false;
        paneComposerRef.current.focusAtEnd();
      }
    };
    window.addEventListener("keydown", capture, true);
    return () => window.removeEventListener("keydown", capture, true);
  }, [
    active,
    editorAttached,
    focused,
    interactive,
    lifecycle,
    mounted,
    paneComposerRef,
    workspaceActive,
  ]);

  useLayoutEffect(() => {
    void composerNavigations;
    if (
      active &&
      mounted &&
      editorAttached &&
      (focusOnArrival.current || arrivalText.current) &&
      paneComposerRef.current
    ) {
      if (arrivalText.current) {
        if (!paneComposerRef.current.insertTextAtEnd(arrivalText.current)) return;
        arrivalText.current = "";
      }
      focusOnArrival.current = false;
      paneComposerRef.current.focusAtEnd();
    }
  }, [active, composerNavigations, editorAttached, mounted, paneComposerRef]);

  return {
    hasBufferedText: () => arrivalText.current !== "",
  };
}
