type PictureUrl = {
  url: string | null;
  state: "queued" | "decoding" | "ready" | "failed";
  decoder?: HTMLImageElement | undefined;
};

type ThumbnailEntry = {
  url: string | null;
  state: "queued" | "building" | "decoding" | "ready" | "passthrough" | "failed";
  decoder?: HTMLImageElement | undefined;
};

const MAX_CONCURRENT_DECODES = 4;
const MAX_CONCURRENT_THUMBNAILS = 2;
const OVERVIEW_THUMBNAIL_MAX_EDGE = 800;

async function buildThumbnailBlob(image: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") {
    return null;
  }
  const bitmap = await createImageBitmap(image);
  try {
    const maxEdge = Math.max(bitmap.width, bitmap.height);
    if (maxEdge <= OVERVIEW_THUMBNAIL_MAX_EDGE) return null;
    const scale = OVERVIEW_THUMBNAIL_MAX_EDGE / maxEdge;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);
      try {
        return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
      } catch {
        return await canvas.convertToBlob({ type: "image/png" });
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    bitmap.close();
  }
}

export function createPanePictureUrls() {
  const entries = new Map<Blob, PictureUrl>();
  const queue = new Set<Blob>();
  const thumbnails = new Map<Blob, ThumbnailEntry>();
  const thumbnailQueue = new Set<Blob>();
  let idle: number | null = null;
  let thumbnailIdle: number | null = null;
  let decoding = 0;
  let buildingThumbnails = 0;
  let overviewActive = false;

  const revoke = (entry: { url: string | null; decoder?: HTMLImageElement | undefined }) => {
    if (entry.url !== null) URL.revokeObjectURL(entry.url);
    entry.url = null;
    entry.decoder = undefined;
  };

  const entryFor = (image: Blob): PictureUrl => {
    const current = entries.get(image);
    if (current?.url) return current;
    const entry: PictureUrl = { url: URL.createObjectURL(image), state: "queued" };
    entries.set(image, entry);
    return entry;
  };

  const thumbnailFor = (image: Blob): ThumbnailEntry => {
    const current = thumbnails.get(image);
    if (current) return current;
    const entry: ThumbnailEntry = { url: null, state: "queued" };
    thumbnails.set(image, entry);
    return entry;
  };

  const decode = (image: Blob, entry: PictureUrl) => {
    queue.delete(image);
    entry.state = "decoding";
    const decoder = new Image();
    entry.decoder = decoder;
    decoder.src = entry.url!;
    return decoder.decode().then(
      () => {
        if (entries.get(image) === entry) {
          entry.state = "ready";
          if (overviewActive && thumbnails.get(image)?.state === "ready") {
            entry.decoder = undefined;
          }
        }
      },
      () => {
        revoke(entry);
        entry.state = "failed";
      },
    );
  };

  const buildThumbnail = async (image: Blob, entry: ThumbnailEntry) => {
    thumbnailQueue.delete(image);
    entry.state = "building";
    try {
      const blob = await buildThumbnailBlob(image);
      if (thumbnails.get(image) !== entry) return;
      if (!blob) {
        entry.state = "passthrough";
        return;
      }
      entry.url = URL.createObjectURL(blob);
      entry.state = "decoding";
      const decoder = new Image();
      entry.decoder = decoder;
      decoder.src = entry.url;
      await decoder.decode();
      if (thumbnails.get(image) !== entry) {
        revoke(entry);
        return;
      }
      entry.state = "ready";
      if (overviewActive) {
        const full = entries.get(image);
        if (full) full.decoder = undefined;
      }
    } catch {
      revoke(entry);
      entry.state = "failed";
    }
  };

  const scheduleThumbnails = () => {
    if (
      thumbnailIdle !== null ||
      buildingThumbnails >= MAX_CONCURRENT_THUMBNAILS ||
      thumbnailQueue.size === 0
    ) {
      return;
    }
    thumbnailIdle = requestIdleCallback(() => {
      thumbnailIdle = null;
      while (buildingThumbnails < MAX_CONCURRENT_THUMBNAILS && thumbnailQueue.size > 0) {
        const image = thumbnailQueue.values().next().value;
        if (!image) break;
        const entry = thumbnailFor(image);
        if (entry.state !== "queued") {
          thumbnailQueue.delete(image);
          continue;
        }
        buildingThumbnails += 1;
        void buildThumbnail(image, entry).finally(() => {
          buildingThumbnails -= 1;
          scheduleThumbnails();
        });
      }
    });
  };

  const schedule = () => {
    if (idle !== null || decoding >= MAX_CONCURRENT_DECODES || queue.size === 0) return;
    idle = requestIdleCallback(() => {
      idle = null;
      while (decoding < MAX_CONCURRENT_DECODES && queue.size > 0) {
        const image = queue.values().next().value;
        if (!image) break;
        decoding += 1;
        void decode(image, entryFor(image)).finally(() => {
          decoding -= 1;
          schedule();
        });
      }
    });
  };

  return {
    urlFor: (image: Blob): string => {
      const entry = entryFor(image);
      if (entry.state === "queued") queue.add(image);
      schedule();
      return entry.url!;
    },
    shownUrl: (image: Blob): string => {
      const entry = entryFor(image);
      if (entry.state === "queued") void decode(image, entry);
      return entry.url!;
    },
    preparedUrl: (image: Blob): string | null => {
      const entry = entries.get(image);
      return entry?.state === "ready" ? entry.url : null;
    },
    overviewUrlFor: (image: Blob): string => {
      const thumb = thumbnailFor(image);
      if (thumb.state === "ready" && thumb.url) return thumb.url;
      if (thumb.state === "queued") {
        thumbnailQueue.add(image);
        scheduleThumbnails();
      }
      const entry = entryFor(image);
      if (entry.state === "queued") queue.add(image);
      schedule();
      return entry.url!;
    },
    preparedOverviewUrl: (image: Blob): string | null => {
      const thumb = thumbnails.get(image);
      if (thumb?.state === "ready" && thumb.url) return thumb.url;
      if (!thumb || thumb.state === "queued") {
        thumbnailFor(image);
        thumbnailQueue.add(image);
        scheduleThumbnails();
      }
      const entry = entries.get(image);
      return entry?.state === "ready" ? entry.url : null;
    },
    setOverviewMode: (active: boolean) => {
      if (overviewActive === active) return;
      overviewActive = active;
      if (active) {
        for (const [image, entry] of entries) {
          if (thumbnails.get(image)?.state === "ready") {
            entry.decoder = undefined;
          }
        }
      }
    },
    retain(images: ReadonlySet<Blob>) {
      for (const [image, entry] of entries) {
        if (images.has(image)) continue;
        revoke(entry);
        entries.delete(image);
      }
      for (const [image, entry] of thumbnails) {
        if (images.has(image)) continue;
        revoke(entry);
        thumbnails.delete(image);
      }
      queue.clear();
      thumbnailQueue.clear();
      for (const image of images) {
        const entry = entries.get(image);
        if (!entry || entry.state === "queued") queue.add(image);
        const thumb = thumbnails.get(image);
        if (!thumb || thumb.state === "queued") thumbnailQueue.add(image);
      }
      schedule();
      scheduleThumbnails();
    },
    dispose() {
      if (idle !== null) cancelIdleCallback(idle);
      if (thumbnailIdle !== null) cancelIdleCallback(thumbnailIdle);
      idle = null;
      thumbnailIdle = null;
      queue.clear();
      thumbnailQueue.clear();
      for (const entry of entries.values()) revoke(entry);
      for (const entry of thumbnails.values()) revoke(entry);
      entries.clear();
      thumbnails.clear();
    },
  };
}
