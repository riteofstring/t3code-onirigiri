const INPUT_ACTIVITY_EVENTS = [
  "keydown",
  "beforeinput",
  "input",
  "compositionstart",
  "pointerdown",
  "pointerup",
  "pointercancel",
  "lostpointercapture",
  "wheel",
  "blur",
] as const;

type InputActivityListener = (event: Event) => void;

const listeners = new Set<InputActivityListener>();
let attached = false;

function dispatch(event: Event) {
  if (event.type === "blur" && event.target !== window) return;
  for (const listener of listeners) {
    listener(event);
  }
}

function attach() {
  if (attached || typeof window === "undefined") return;
  attached = true;
  for (const type of INPUT_ACTIVITY_EVENTS) {
    window.addEventListener(type, dispatch, { capture: true, passive: true });
  }
}

function detach() {
  if (!attached || typeof window === "undefined") return;
  attached = false;
  for (const type of INPUT_ACTIVITY_EVENTS) {
    window.removeEventListener(type, dispatch, { capture: true });
  }
}

export function subscribeInputActivity(listener: InputActivityListener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) detach();
  };
}
