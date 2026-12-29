export interface GridPanePosition {
  readonly plane: number;
  readonly slot: number;
}

const ROW_DISTANCE_WEIGHT = 1000;

export function gridDistance(
  pane: GridPanePosition | undefined,
  center: GridPanePosition | undefined,
): number {
  if (!pane) return Number.MAX_SAFE_INTEGER;
  return (
    Math.abs(pane.plane - (center?.plane ?? 0)) * ROW_DISTANCE_WEIGHT +
    Math.abs(pane.slot - (center?.slot ?? 0))
  );
}

export function isAdjacentGridPosition(
  pane: GridPanePosition | undefined,
  center: GridPanePosition | undefined,
): boolean {
  if (!pane) return false;
  const planeDelta = Math.abs(pane.plane - (center?.plane ?? 0));
  const slotDelta = Math.abs(pane.slot - (center?.slot ?? 0));
  return (planeDelta === 1 && slotDelta === 0) || (planeDelta === 0 && slotDelta === 1);
}

export function nearestPaneId(
  ids: Iterable<string>,
  distanceOf: (id: string) => number,
  wanted?: (id: string) => boolean,
): string | undefined {
  let best: string | undefined;
  let shortest = Infinity;
  for (const id of ids) {
    if (wanted && !wanted(id)) continue;
    const score = distanceOf(id);
    if (score < shortest) {
      best = id;
      shortest = score;
    }
  }
  return best;
}

export function selectRecentPaneIds(
  seenAt: ReadonlyMap<string, number>,
  panes: ReadonlyMap<string, GridPanePosition>,
  keep: ReadonlySet<string>,
  limit: number,
): Set<string> {
  return new Set(
    [...seenAt]
      .filter(([id]) => panes.has(id) && !keep.has(id))
      .sort(([, a], [, b]) => b - a)
      .slice(0, limit)
      .map(([id]) => id),
  );
}
