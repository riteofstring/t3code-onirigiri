export interface Transform2D {
  x: number;
  y: number;
  scale: number;
}

export interface StagePaneBox {
  left: number;
  top: number;
  width: number;
  height: number;
  unscaledWidth: number;
}

export function parseTransform2D(transform: string): Transform2D | null {
  if (!transform) return null;
  const match = /translate(?:3d)?\(\s*([+-]?[\d.eE+-]+)px,\s*([+-]?[\d.eE+-]+)px/.exec(transform);
  if (!match) return null;
  const x = Number.parseFloat(match[1]!);
  const y = Number.parseFloat(match[2]!);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const scaleMatch = /scale\(\s*([+-]?[\d.eE+-]+)\s*\)/.exec(transform);
  const scale = scaleMatch ? Number.parseFloat(scaleMatch[1]!) : 1;
  return Number.isFinite(scale) && scale > 0 ? { x, y, scale } : null;
}

export function paneBoxInStage(
  pane: HTMLElement,
  worldTransform: Transform2D | null,
  stageRect: () => { left: number; top: number },
): StagePaneBox | null {
  const pt = worldTransform ? parseTransform2D(pane.style.transform) : null;
  const pw = pt ? Number.parseFloat(pane.style.width) : Number.NaN;
  const ph = pt ? Number.parseFloat(pane.style.height) : Number.NaN;
  if (worldTransform && pt && Number.isFinite(pw) && Number.isFinite(ph) && pw > 0 && ph > 0) {
    return {
      left: worldTransform.x + pt.x * worldTransform.scale,
      top: worldTransform.y + pt.y * worldTransform.scale,
      width: pw * pt.scale * worldTransform.scale,
      height: ph * pt.scale * worldTransform.scale,
      unscaledWidth: pw,
    };
  }
  const rect = pane.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const view = stageRect();
  return {
    left: rect.left - view.left,
    top: rect.top - view.top,
    width: rect.width,
    height: rect.height,
    unscaledWidth: pane.offsetWidth,
  };
}
