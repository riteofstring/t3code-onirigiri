import { createContext, startTransition, use, useEffect, useState } from "react";

import { PICTURE_IDLE_BUDGET_MS, PICTURE_REST_MS } from "./panePictureIdle";

const MAX_MOUNTED = 10;
// With "keep recent chats", the chats viewed last stay loaded wherever they are, as many as this.
const RECENT_CHATS = 8;
const DATA_READY = 6;
// Offscreen chats kept loaded under their pictures, nearest first, so walking to one finds it live.
const NEIGHBOURS_LOADED = 4;
const DATA_IDLE_BUDGET_MS = PICTURE_IDLE_BUDGET_MS;
const QUIET_MS = 500;
const TEXT_EVENTS = new Set(["beforeinput", "input", "compositionstart"]);
// Visible chats load one at a time, the focused chat first and then the nearest: each starts once the
// one before it is interactive, or after this long.
const ARRIVAL_WAIT_MS = 2500;
const PICTURE_TIMEOUT_MS = 10_000;
const PICTURE_RETRY_MS = 5 * 60_000;
const STORED_PICTURES_WAIT_MS = 2000;

export interface PanePosition {
  readonly paneId: string;
  readonly plane: number;
  readonly slot: number;
}

export type PictureMount = "background" | "ordinary" | null;

export interface ChatRemoval {
  readonly blocksRemoval: (transit?: boolean) => boolean;
  readonly prepareRemoval: () => void;
}

export function createPaneLifecycleStore(
  initialPanes: readonly PanePosition[],
  focusedPaneId: string | null,
  maxMounted = MAX_MOUNTED,
) {
  let panes = new Map(initialPanes.map((pane) => [pane.paneId, pane]));
  let focused = focusedPaneId && panes.has(focusedPaneId) ? focusedPaneId : null;
  const mounted = new Set<string>(focused ? [focused] : []);
  const visible = new Set<string>();
  const loaded = new Set<string>();
  let quietSince = performance.now();
  const visited = new Set<string>();
  const focusedAt = new Map<string, number>(focused ? [[focused, performance.now()]] : []);
  const seenAt = new Map<string, number>(focusedAt);
  const listeners = new Map<string, Set<() => void>>();
  const dataListeners = new Map<string, Set<() => void>>();
  const motionListeners = new Set<() => void>();
  const pointers = new Set<number>();
  const retryAt = new Map<string, number>();
  const chats = new Map<string, ChatRemoval>();
  const motionHolds = new Map<string, boolean>();
  const deferred = new Set<string>();
  const pendingComposers = new Set<string>();
  const presented = new Set<string>();
  const overdue = new Set<string>();
  let arriving: { paneId: string; since: number } | null = null;
  let arrivalTimer: ReturnType<typeof setTimeout> | null = null;
  const dataReady = new Set<string>();
  let arrivalFrame: number | null = null;
  const covered = new Set<string>();
  let revealFrame: number | null = null;
  let revealStep = 0;
  let moving = false;
  let keepNeighbours = false;
  let keepRecent = false;
  let overview = false;
  let overviewFocus: string | null = null;
  let backgroundPictures = false;
  let pictureRestMs = PICTURE_REST_MS;
  let neighbourLoadMode: "after-chat" | "after-composer" = "after-chat";
  let picturesReady = true;
  let storedTimer: ReturnType<typeof setTimeout> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let idle: number | null = null;
  let dataIdle: number | null = null;
  let hasPicture: (paneId: string) => boolean = () => false;
  let hasCover: (paneId: string) => boolean = () => false;
  let canPicture: (paneId: string, visited: boolean) => boolean = () => true;
  let capturing: { paneId: string; since: number } | null = null;
  let disposed = false;

  const notifyData = (paneId: string) => {
    for (const listener of dataListeners.get(paneId) ?? []) listener();
  };
  const notify = (paneId: string) => {
    for (const listener of listeners.get(paneId) ?? []) listener();
  };
  const mount = (paneId: string) => {
    if (!mounted.has(paneId)) {
      mounted.add(paneId);
      if (chats.has(paneId)) {
        deferred.add(paneId);
        if (retained().has(paneId)) pendingComposers.add(paneId);
      } else deferred.delete(paneId);
      startTransition(() => notify(paneId));
    }
  };
  const arrive = (id: string) => {
    covered.delete(id);
    motionHolds.set(id, true);
    if (chats.has(id)) mount(id);
    revealStep += 1;
    for (const listener of motionListeners) listener();
  };
  const releasable = (paneId: string) => !chats.get(paneId)?.blocksRemoval();
  const evict = (paneId: string) => {
    chats.get(paneId)?.prepareRemoval();
    unmount(paneId);
  };
  const unmount = (paneId: string) => {
    loaded.delete(paneId);
    pendingComposers.delete(paneId);
    if (chats.has(paneId)) deferred.add(paneId);
    if (mounted.delete(paneId)) notify(paneId);
  };
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    if (idle !== null) cancelIdleCallback(idle);
    if (dataIdle !== null) cancelIdleCallback(dataIdle);
    timer = null;
    idle = null;
    dataIdle = null;
  };
  const retained = () => {
    if (overview) return new Set<string>();
    const ids = new Set(visible);
    if (!focused) return ids;
    ids.add(focused);
    if (keepNeighbours) for (const id of panes.keys()) if (adjacent(id)) ids.add(id);
    return ids;
  };
  /** Mounts the next visible pane unless a chat ahead of it is still loading; true while one is. */
  const admitArrivals = (keep: Set<string>) => {
    if (arrivalTimer !== null) clearTimeout(arrivalTimer);
    arrivalTimer = null;
    for (;;) {
      const loading = nearest(
        mounted,
        (id) =>
          keep.has(id) &&
          chats.has(id) &&
          (neighbourLoadMode === "after-composer"
            ? pendingComposers.has(id)
            : !presented.has(id)) &&
          !overdue.has(id),
      );
      if (loading === undefined) {
        arriving = null;
        const next = nearest(keep, (id) => panes.has(id) && !mounted.has(id));
        if (next === undefined) return false;
        mount(next);
        continue;
      }
      if (arriving?.paneId !== loading) arriving = { paneId: loading, since: performance.now() };
      const remaining = ARRIVAL_WAIT_MS - (performance.now() - arriving.since);
      if (remaining > 0) {
        arrivalTimer = setTimeout(schedule, remaining);
        return true;
      }
      overdue.add(loading);
    }
  };
  const reconcile = () => {
    if (moving || pointers.size > 0) return;
    const keep = retained();
    for (const id of pendingComposers) if (!keep.has(id)) pendingComposers.delete(id);
    if (focused && keep.has(focused)) mount(focused);
    if (admitArrivals(keep)) return;
    if (mounted.size <= capacity(keep) || performance.now() - quietSince < QUIET_MS) return;
    const recent = recentlyViewed(keep);
    for (const id of [...mounted].sort(evictionOrder)) {
      if (mounted.size <= capacity(keep)) break;
      if (
        !keep.has(id) &&
        !recent.has(id) &&
        id !== capturing?.paneId &&
        hasPicture(id) &&
        releasable(id)
      )
        evict(id);
    }
  };
  const recentlyViewed = (keep: Set<string>) =>
    keepRecent
      ? new Set(
          [...seenAt]
            .filter(([id]) => panes.has(id) && !keep.has(id))
            .sort(([, a], [, b]) => b - a)
            .slice(0, RECENT_CHATS)
            .map(([id]) => id),
        )
      : new Set<string>();
  const capacity = (keep: Set<string>) =>
    keepRecent ? keep.size + RECENT_CHATS : Math.max(maxMounted, keep.size);
  const evictionOrder = (a: string, b: string) =>
    (keepRecent ? (seenAt.get(a) ?? 0) - (seenAt.get(b) ?? 0) : 0) || distance(b) - distance(a);
  const release = (retry: boolean) => {
    if (!capturing) return;
    const { paneId } = capturing;
    capturing = null;
    if (hasPicture(paneId) || retry) retryAt.delete(paneId);
    // Input arrived while this chat was still loading for its picture. Drop the half-built tree, or
    // it finishes mounting during the move that the input starts; a frame later, so the key that
    // arrived paints first.
    if (retry && !loaded.has(paneId))
      requestAnimationFrame(() => {
        if (
          !disposed &&
          capturing?.paneId !== paneId &&
          !loaded.has(paneId) &&
          !retained().has(paneId)
        )
          unmount(paneId);
      });
  };
  const adjacent = (paneId: string) => [1, 1000].includes(distance(paneId));
  const distance = (paneId: string) => {
    const pane = panes.get(paneId);
    if (!pane) return Number.MAX_SAFE_INTEGER;
    const centerId = focused ?? (overview ? overviewFocus : null);
    const center = centerId ? panes.get(centerId) : undefined;
    return (
      Math.abs(pane.plane - (center?.plane ?? 0)) * 1000 + Math.abs(pane.slot - (center?.slot ?? 0))
    );
  };
  function nearest(ids: Iterable<string>, wanted?: (id: string) => boolean) {
    let best: string | undefined;
    let shortest = Infinity;
    for (const id of ids) {
      if (wanted && !wanted(id)) continue;
      const score = distance(id);
      if (score < shortest) {
        best = id;
        shortest = score;
      }
    }
    return best;
  }
  const nextPicture = () =>
    [...panes.keys()]
      .filter(
        (id) =>
          !mounted.has(id) &&
          (overview || !visible.has(id)) &&
          !hasPicture(id) &&
          canPicture(id, visited.has(id)) &&
          (retryAt.get(id) ?? 0) <= performance.now(),
      )
      .sort(
        (a, b) =>
          (focusedAt.get(b) ?? 0) - (focusedAt.get(a) ?? 0) ||
          Number(visible.has(b)) - Number(visible.has(a)) ||
          distance(a) - distance(b) ||
          Number(hasCover(a)) - Number(hasCover(b)),
      )[0];
  const nextNeighbour = () =>
    overview
      ? undefined
      : [...panes.keys()]
          .filter((id) => id !== focused && !visible.has(id))
          .sort((a, b) => distance(a) - distance(b))
          .slice(0, NEIGHBOURS_LOADED)
          .find((id) => !mounted.has(id));
  const nearestOffscreen = () =>
    overview
      ? [...panes.keys()]
          .filter(
            (id) =>
              !mounted.has(id) &&
              !hasPicture(id) &&
              canPicture(id, visited.has(id)) &&
              (retryAt.get(id) ?? 0) <= performance.now(),
          )
          .sort(
            (a, b) =>
              (focusedAt.get(b) ?? 0) - (focusedAt.get(a) ?? 0) ||
              Number(visible.has(b)) - Number(visible.has(a)) ||
              distance(a) - distance(b),
          )
          .slice(0, DATA_READY)
      : [...panes.keys()]
          .filter((id) => id !== focused && !visible.has(id) && !mounted.has(id))
          .sort((a, b) => distance(a) - distance(b))
          .slice(0, DATA_READY);
  const keepDataReady = () => {
    const near = nearestOffscreen();
    if (overview && near.length === 0) return;
    for (const id of dataReady)
      if (!near.includes(id)) {
        dataReady.delete(id);
        notifyData(id);
      }
    if (near.every((id) => dataReady.has(id))) return;
    dataIdle = requestIdleCallback((deadline) => {
      dataIdle = null;
      if (moving || pointers.size > 0) return;
      if (deadline.timeRemaining() >= DATA_IDLE_BUDGET_MS) {
        const next = nearestOffscreen().find((id) => !dataReady.has(id));
        if (!next) return;
        dataReady.add(next);
        notifyData(next);
      }
      keepDataReady();
    });
  };
  // A composer that outlasted its wait no longer holds the other chats' timelines or pictures back.
  const awaitsComposer = () => [...pendingComposers].some((id) => !overdue.has(id));
  const nextTimeline = () => {
    if (!deferred.size) return;
    const keep = retained();
    return nearest(mounted, (id) => deferred.has(id) && keep.has(id));
  };
  const revealTimelines = () => {
    if (moving || arrivalFrame !== null || awaitsComposer() || nextTimeline() === undefined) return;
    arrivalFrame = requestAnimationFrame(() => {
      arrivalFrame = requestAnimationFrame(() => {
        arrivalFrame = null;
        if (moving || awaitsComposer()) return;
        const next = nextTimeline();
        if (next !== undefined && deferred.delete(next)) notify(next);
        schedule();
      });
    });
  };
  // Chats that kept their DOM under a picture come back one at a time, nearest first: showing
  // every visible chat in the frame the camera stops was one long stall.
  const revealCovered = () => {
    const keep = retained();
    for (const id of covered) if (!keep.has(id) || id === focused) covered.delete(id);
    if (revealFrame !== null || covered.size === 0) return;
    revealFrame = requestAnimationFrame(() => {
      revealFrame = requestAnimationFrame(() => {
        revealFrame = null;
        if (moving) return;
        const next = nearest(covered);
        if (next === undefined) return;
        covered.delete(next);
        revealStep += 1;
        for (const listener of motionListeners) listener();
        revealCovered();
      });
    });
  };
  const schedule = () => {
    cancel();
    if (disposed) return;
    reconcile();
    revealTimelines();
    if (moving || pointers.size > 0) return;
    const quietRemaining = QUIET_MS - (performance.now() - quietSince);
    if (quietRemaining > 0) {
      timer = setTimeout(schedule, quietRemaining);
      return;
    }
    if (focused && panes.has(focused)) mount(focused);
    if (
      awaitsComposer() ||
      arrivalTimer !== null ||
      nextTimeline() !== undefined ||
      !backgroundPictures ||
      !picturesReady
    )
      return;
    keepDataReady();
    // A chat loaded in the background mounts its timeline in a later idle period than its
    // composer: both in one step was a single task of several hundred milliseconds.
    // One whose composer never loads is left to the picture timeout below and holds nothing back.
    const staged = nearest(mounted, (id) => deferred.has(id) && loaded.has(id));
    if (staged !== undefined) {
      const rest = pictureRestMs - (performance.now() - quietSince);
      if (rest > 0) {
        timer = setTimeout(schedule, rest);
        return;
      }
      idle = requestIdleCallback((deadline) => {
        idle = null;
        if (moving || pointers.size > 0 || performance.now() - quietSince < pictureRestMs) return;
        if (!deadline.didTimeout && deadline.timeRemaining() >= PICTURE_IDLE_BUDGET_MS) {
          if (deferred.delete(staged)) notify(staged);
        }
        timer = setTimeout(schedule, 16);
      });
      return;
    }
    if (capturing) {
      if (
        (loaded.has(capturing.paneId) && hasPicture(capturing.paneId)) ||
        !panes.has(capturing.paneId)
      )
        release(false);
      else if (performance.now() - capturing.since >= PICTURE_TIMEOUT_MS) release(false);
      else {
        timer = setTimeout(schedule, 50);
        return;
      }
    }
    const restRemaining = pictureRestMs - (performance.now() - quietSince);
    if (restRemaining > 0) {
      timer = setTimeout(schedule, restRemaining);
      return;
    }
    const paneId = nextPicture() ?? nextNeighbour();
    if (!paneId) {
      const retry = Math.min(
        ...[...retryAt]
          .filter(([id]) => panes.has(id) && !hasPicture(id) && canPicture(id, visited.has(id)))
          .map(([, at]) => at),
      );
      if (retry > performance.now() && Number.isFinite(retry))
        timer = setTimeout(schedule, retry - performance.now());
      return;
    }
    idle = requestIdleCallback((deadline) => {
      idle = null;
      if (moving || pointers.size > 0 || performance.now() - quietSince < pictureRestMs) return;
      if (deadline.didTimeout || deadline.timeRemaining() < PICTURE_IDLE_BUDGET_MS) {
        timer = setTimeout(schedule, 50);
        return;
      }
      const keep = retained();
      if (mounted.size >= capacity(keep)) {
        const recent = recentlyViewed(keep);
        const farthest = [...mounted]
          .filter((id) => !keep.has(id) && !recent.has(id) && hasPicture(id))
          .sort(evictionOrder)
          .find(releasable);
        if (
          !farthest ||
          (!keepRecent && hasPicture(paneId) && distance(farthest) <= distance(paneId))
        )
          return;
        evict(farthest);
      }
      const since = performance.now();
      capturing = { paneId, since };
      retryAt.set(paneId, since + PICTURE_RETRY_MS);
      mount(paneId);
      timer = setTimeout(schedule, 50);
    });
  };
  const noteInput = (event: Event) => {
    if (event.type === "blur" && event.target !== window) return;
    if (event.type === "pointerdown") pointers.add((event as PointerEvent).pointerId);
    else if (event.type === "blur") pointers.clear();
    else if (["pointerup", "pointercancel", "lostpointercapture"].includes(event.type))
      pointers.delete((event as PointerEvent).pointerId);
    quietSince = performance.now();
    cancel();
    release(true);
    // Text events follow a key that already told the listeners; they only restart the rest.
    if (!TEXT_EVENTS.has(event.type)) for (const listener of motionListeners) listener();
    schedule();
  };
  const inputEvents = [
    "keydown",
    "pointerdown",
    "pointerup",
    "pointercancel",
    "lostpointercapture",
    "wheel",
    "beforeinput",
    "input",
    "compositionstart",
    "blur",
  ] as const;
  for (const type of inputEvents)
    window.addEventListener(type, noteInput, { capture: true, passive: true });

  reconcile();
  const store = {
    registerChat: (paneId: string, chat: ChatRemoval) => {
      chats.set(paneId, chat);
      if (moving && !overview && paneId === focused) arrive(paneId);
      return () => {
        chats.delete(paneId);
        deferred.delete(paneId);
        pendingComposers.delete(paneId);
        schedule();
      };
    },
    holdsLiveInMotion: (paneId: string) => motionHolds.get(paneId),
    focusedAt: (paneId: string) => focusedAt.get(paneId) ?? 0,
    timelineDeferred: (paneId: string) => deferred.has(paneId),
    keepsDataReady: (paneId: string) =>
      dataReady.has(paneId) || (!overview && visible.has(paneId) && !mounted.has(paneId)),
    subscribeDataReady: (paneId: string, listener: () => void) => {
      let entries = dataListeners.get(paneId);
      if (!entries) dataListeners.set(paneId, (entries = new Set()));
      entries.add(listener);
      return () => {
        entries.delete(listener);
        if (entries.size === 0) dataListeners.delete(paneId);
      };
    },
    composerReady: (paneId: string) => {
      if (!pendingComposers.delete(paneId)) return;
      schedule();
    },
    isPresented: (paneId: string) => presented.has(paneId),
    isMounted: (paneId: string) => mounted.has(paneId),
    /** Mounts a chat that takes another's place, such as a tab, before its first frame. */
    admit: (paneId: string) => {
      mounted.add(paneId);
      deferred.delete(paneId);
      seenAt.set(paneId, performance.now());
    },
    status: () => ({
      "chats loaded": mounted.size,
      "background pictures": backgroundPictures && picturesReady,
      "picturing now": capturing?.paneId.slice(-8) ?? "nothing",
      "at rest for": `${Math.round((performance.now() - quietSince) / 100) / 10} s${moving ? " (moving)" : ""}`,
    }),
    /** True while a chat that is back at rest still shows its picture, waiting its turn to reappear. */
    coveredAtRest: (paneId: string) => covered.has(paneId) && paneId !== focused,
    revealStep: () => revealStep,
    isMoving: () => moving || pointers.size > 0,
    isCameraMoving: () => moving,
    /** True once nothing has moved or been pressed for the rest that pictures wait for. */
    isRested: () =>
      !moving && pointers.size === 0 && performance.now() - quietSince >= pictureRestMs,
    /** Reports whether a chat's live contents are on screen and interactive. */
    setPresented: (paneId: string, shown: boolean) => {
      if (shown === presented.has(paneId)) return;
      if (shown) presented.add(paneId);
      else presented.delete(paneId);
      if (overview) {
        revealStep += 1;
        for (const listener of motionListeners) listener();
      }
      if (shown) schedule();
    },
    contentMounted: (paneId: string) => {
      loaded.add(paneId);
      if (overview && capturing?.paneId === paneId && deferred.delete(paneId)) {
        notify(paneId);
        return;
      }
      if (deferred.has(paneId) && !moving && pointers.size === 0) schedule();
    },
    pictureMount: (paneId: string): PictureMount =>
      !mounted.has(paneId) ? null : capturing?.paneId === paneId ? "background" : "ordinary",
    subscribeMotion: (listener: () => void) => {
      motionListeners.add(listener);
      return () => {
        motionListeners.delete(listener);
      };
    },
    subscribe: (paneId: string, listener: () => void) => {
      let entries = listeners.get(paneId);
      if (!entries) listeners.set(paneId, (entries = new Set()));
      entries.add(listener);
      return () => {
        entries.delete(listener);
        if (entries.size === 0) listeners.delete(paneId);
      };
    },
    pictureFailed: (paneId: string, startedAt: number) => {
      if (capturing?.paneId === paneId && startedAt >= capturing.since) {
        release(false);
        schedule();
      }
    },
    setMoving: (next: boolean) => {
      if (moving === next) return;
      moving = next;
      quietSince = performance.now();
      if (moving) {
        if (arrivalFrame !== null) cancelAnimationFrame(arrivalFrame);
        if (revealFrame !== null) cancelAnimationFrame(revealFrame);
        arrivalFrame = revealFrame = null;
        covered.clear();
        arriving = null;
        overdue.clear();
        motionHolds.clear();
        for (const id of mounted) {
          const chat = chats.get(id);
          if (!chat) continue;
          const holds = chat.blocksRemoval() || id === focused;
          motionHolds.set(id, holds);
          if (!holds) {
            chat.prepareRemoval();
            covered.add(id);
          }
        }
        cancel();
        release(true);
      } else {
        motionHolds.clear();
        revealCovered();
        schedule();
      }
      for (const listener of motionListeners) listener();
    },
    setOverview: (active: boolean, paneId: string | null) => {
      const returning = overview && !active && moving && paneId !== null && focused === paneId;
      const changed = overview !== active;
      overview = active;
      if (changed) for (const id of visible) if (!mounted.has(id)) notifyData(id);
      if (returning) arrive(paneId);
      store.setFocus(paneId);
      schedule();
    },
    setOverviewFocus: (paneId: string | null) => {
      if (overviewFocus === paneId) return;
      overviewFocus = paneId;
      if (overview) schedule();
    },
    setKeepRecent: (next: boolean) => {
      if (keepRecent === next) return;
      keepRecent = next;
      schedule();
    },
    setPictureRestMs: (next: number) => {
      const clamped = Math.max(0, Math.min(10_000, Math.round(next)));
      if (pictureRestMs === clamped) return;
      pictureRestMs = clamped;
      schedule();
    },
    setNeighbourLoadMode: (next: "after-chat" | "after-composer") => {
      if (neighbourLoadMode === next) return;
      neighbourLoadMode = next;
      schedule();
    },
    setKeepNeighbours: (next: boolean) => {
      if (keepNeighbours === next) return;
      keepNeighbours = next;
      reconcile();
    },
    setFocus: (paneId: string | null) => {
      if (focused === paneId || (paneId !== null && !panes.has(paneId))) return;
      const previous = focused;
      focused = paneId;
      arriving = null;
      overdue.clear();
      if (paneId !== null) {
        focusedAt.set(paneId, performance.now());
        seenAt.set(paneId, performance.now());
      }
      if (moving) {
        let changed = false;
        if (previous && motionHolds.get(previous) && mounted.has(previous)) {
          const left = chats.get(previous);
          const transit =
            deferred.has(previous) && !presented.has(previous) && !visible.has(previous);
          if (left && !left.blocksRemoval(transit)) {
            left.prepareRemoval();
            if (transit) {
              motionHolds.delete(previous);
              unmount(previous);
            } else {
              motionHolds.set(previous, false);
              covered.add(previous);
            }
            changed = true;
          }
        }
        if (paneId !== null && !overview) arrive(paneId);
        else if (changed) {
          revealStep += 1;
          for (const listener of motionListeners) listener();
        }
      }
      if (capturing?.paneId === focused) {
        capturing = null;
        retryAt.delete(paneId!);
      }
      reconcile();
      schedule();
    },
    setPanes: (next: readonly PanePosition[]) => {
      panes = new Map(next.map((pane) => [pane.paneId, pane]));
      if (focused && !panes.has(focused)) focused = null;
      if (capturing && !panes.has(capturing.paneId)) release(false);
      for (const id of mounted) if (!panes.has(id)) unmount(id);
      for (const ids of [
        visible,
        visited,
        loaded,
        deferred,
        pendingComposers,
        dataReady,
        covered,
        presented,
        overdue,
      ])
        for (const id of ids) if (!panes.has(id)) ids.delete(id);
      for (const entries of [retryAt, motionHolds, focusedAt, seenAt])
        for (const id of entries.keys()) if (!panes.has(id)) entries.delete(id);
      schedule();
    },
    setBackgroundPictures: (enabled: boolean) => {
      backgroundPictures = enabled;
      if (!enabled) release(true);
      schedule();
    },
    setPictures: (
      pictured: (paneId: string) => boolean,
      {
        loaded = true,
        eligible = () => true,
        covered = pictured,
      }: {
        loaded?: boolean;
        eligible?: (paneId: string, visited: boolean) => boolean;
        covered?: (paneId: string) => boolean;
      } = {},
    ) => {
      hasPicture = pictured;
      hasCover = covered;
      canPicture = eligible;
      picturesReady = loaded;
      if (loaded && storedTimer !== null) {
        clearTimeout(storedTimer);
        storedTimer = null;
      } else if (!loaded && storedTimer === null)
        storedTimer = setTimeout(() => {
          storedTimer = null;
          picturesReady = true;
          schedule();
        }, STORED_PICTURES_WAIT_MS);
      schedule();
      for (const listener of motionListeners) listener();
    },
    setVisible: (paneId: string, isVisible: boolean) => {
      const changed = isVisible !== visible.has(paneId);
      if (changed) seenAt.set(paneId, performance.now());
      if (isVisible) {
        visible.add(paneId);
        visited.add(paneId);
      } else visible.delete(paneId);
      if (changed && !overview && !mounted.has(paneId)) notifyData(paneId);
      schedule();
    },
    dispose: () => {
      disposed = true;
      if (arrivalFrame !== null) cancelAnimationFrame(arrivalFrame);
      if (revealFrame !== null) cancelAnimationFrame(revealFrame);
      cancel();
      if (arrivalTimer !== null) clearTimeout(arrivalTimer);
      if (storedTimer !== null) clearTimeout(storedTimer);
      for (const type of inputEvents)
        window.removeEventListener(type, noteInput, { capture: true });
    },
  };
  return store;
}

export type PaneLifecycleStore = ReturnType<typeof createPaneLifecycleStore>;

export const PaneLifecycleContext = createContext<PaneLifecycleStore | null>(null);

export function usePaneMounted(paneId: string, visible: boolean): boolean {
  const store = use(PaneLifecycleContext);
  const [mounted, setMounted] = useState(() => store?.isMounted(paneId) ?? true);
  useEffect(() => {
    if (!store) return;
    const sync = () => setMounted(store.isMounted(paneId));
    sync();
    return store.subscribe(paneId, sync);
  }, [store, paneId]);
  useEffect(() => {
    if (!store) return;
    store.setVisible(paneId, visible);
    return () => store.setVisible(paneId, false);
  }, [store, paneId, visible]);
  return mounted;
}
