export function watchMinimapComposer(workspace: HTMLElement) {
  const map = workspace.querySelector<HTMLElement>('[data-onirigiri-slot="minimap"]');
  const stage = map?.parentElement;
  if (!map || !stage) return;

  let overlap: IntersectionObserver | undefined;
  const reset = () => {
    overlap?.disconnect();
    overlap = undefined;
    map.style.removeProperty("visibility");
  };
  const track = () => {
    const composer = workspace.ownerDocument.activeElement?.closest(
      '[data-chat-composer-surface="true"]',
    );
    if (!composer || !stage.contains(composer)) return reset();
    overlap?.disconnect();
    const bounds = stage.getBoundingClientRect();
    const box = map.getBoundingClientRect();
    const margins = [
      bounds.top - box.top,
      box.right - bounds.right,
      box.bottom - bounds.bottom,
      bounds.left - box.left,
    ];
    overlap = new IntersectionObserver(
      ([entry], observer) => {
        if (observer === overlap) map.style.visibility = entry?.isIntersecting ? "hidden" : "";
      },
      { root: stage, rootMargin: margins.map((value) => value + "px").join(" ") },
    );
    overlap.observe(composer);
  };

  const corner = new MutationObserver(track);
  corner.observe(map, { attributes: true, attributeFilter: ["data-corner"] });
  const resize = new ResizeObserver(track);
  resize.observe(stage);
  resize.observe(map);
  stage.addEventListener("focusin", track);
  stage.addEventListener("focusout", reset);
  track();
  return () => {
    resize.disconnect();
    corner.disconnect();
    stage.removeEventListener("focusin", track);
    stage.removeEventListener("focusout", reset);
    reset();
  };
}
