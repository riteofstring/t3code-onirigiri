import { subscribeInputActivity } from "./inputActivity";
import { PICTURE_IDLE_BUDGET_MS } from "./panePictureIdle";

const LIVE_INPUT_QUIET_MS = 400;
const LIVE_STEP_MS = 50;

type Entry = {
  admit: () => void;
};

const queue = new Map<string, Entry>();
let moving = false;
let lastInput = typeof performance !== "undefined" ? performance.now() + 800 : 0;
let idle: number | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeInput: (() => void) | null = null;

const LIVE_INPUT_EVENTS = new Set(["keydown", "pointerdown", "wheel", "beforeinput", "input"]);

function noteInput(event: Event) {
  if (!LIVE_INPUT_EVENTS.has(event.type)) return;
  lastInput = performance.now();
  cancelScheduled();
  schedule();
}

function removeListeners() {
  if (!unsubscribeInput) return;
  unsubscribeInput();
  unsubscribeInput = null;
}

function cleanupIfIdle() {
  if (queue.size === 0) {
    moving = false;
    cancelScheduled();
    removeListeners();
  }
}

function ensureListeners() {
  if (unsubscribeInput) return;
  unsubscribeInput = subscribeInputActivity(noteInput);
}

function cancelScheduled() {
  if (idle !== null) cancelIdleCallback(idle);
  if (timer !== null) clearTimeout(timer);
  idle = null;
  timer = null;
}

function schedule() {
  if (moving || queue.size === 0 || idle !== null || timer !== null) return;
  const wait = lastInput + LIVE_INPUT_QUIET_MS - performance.now();
  if (wait > 0) {
    timer = setTimeout(() => {
      timer = null;
      schedule();
    }, wait);
    return;
  }
  idle = requestIdleCallback((deadline) => {
    idle = null;
    if (moving || queue.size === 0) return;
    const stillWaiting = lastInput + LIVE_INPUT_QUIET_MS - performance.now();
    if (stillWaiting > 0) {
      schedule();
      return;
    }
    if (deadline.timeRemaining() < PICTURE_IDLE_BUDGET_MS) {
      timer = setTimeout(() => {
        timer = null;
        schedule();
      }, 16);
      return;
    }
    const next = queue.entries().next().value as [string, Entry] | undefined;
    if (!next) return;
    queue.delete(next[0]);
    next[1].admit();
    if (queue.size > 0) {
      timer = setTimeout(() => {
        timer = null;
        schedule();
      }, LIVE_STEP_MS);
    } else {
      cleanupIfIdle();
    }
  });
}

export function setLiveCameraMoving(nextMoving: boolean) {
  if (moving === nextMoving) return;
  moving = nextMoving;
  cancelScheduled();
  if (!moving) schedule();
}

export function enqueueLiveOffscreenMount(paneId: string, admit: () => void): () => void {
  ensureListeners();
  queue.set(paneId, { admit });
  schedule();
  return () => {
    if (queue.get(paneId)?.admit === admit) {
      queue.delete(paneId);
      cleanupIfIdle();
    }
  };
}
