type PictureUrl = {
  url: string | null;
  state: "queued" | "decoding" | "ready" | "failed";
  decoder?: HTMLImageElement;
};

type OverviewEntry = { kind: "same" } | { kind: "thumb"; entry: PictureUrl };

const MAX_CONCURRENT_DECODES = 4;
const MAX_CONCURRENT_THUMBS = 2;
const OVERVIEW_MAX_EDGE = 1024;
const OVERVIEW_THRESHOLD_EDGE = 1120;

export function createPanePictureUrls() {
  const entries = new Map<Blob, PictureUrl>();
  const overviewEntries = new Map<Blob, OverviewEntry>();
  const queue = new Set<Blob>();
  const overviewQueue = new Set<Blob>();
  let idle: number | null = null;
  let overviewIdle: number | null = null;
  let decoding = 0;
  let buildingThumbs = 0;

  const revoke = (entry: PictureUrl) => {
    if (entry.url !== null) URL.revokeObjectURL(entry.url);
    entry.url = null;
    delete entry.decoder;
  };

  const entryFor = (image: Blob): PictureUrl => {
    const current = entries.get(image);
    if (current?.url) return current;
    const entry: PictureUrl = { url: URL.createObjectURL(image), state: "queued" };
    entries.set(image, entry);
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
        if (entries.get(image) === entry) entry.state = "ready";
      },
      () => {
        revoke(entry);
        entry.state = "failed";
      },
    );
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

  let disposed = false;

  const buildOverviewThumb = async (image: Blob) => {
    if (disposed) return;
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") {
      overviewEntries.set(image, { kind: "same" });
      return;
    }
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(image);
      if (disposed) return;
      const longest = Math.max(bitmap.width, bitmap.height);
      if (longest <= OVERVIEW_THRESHOLD_EDGE) {
        overviewEntries.set(image, { kind: "same" });
        return;
      }
      const scale = OVERVIEW_MAX_EDGE / longest;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        overviewEntries.set(image, { kind: "same" });
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      bitmap = null;
      const blob =
        (await canvas.convertToBlob({ type: "image/webp", quality: 0.9 }).catch(() => null)) ??
        (await canvas.convertToBlob({ type: "image/png" }));
      if (disposed) return;
      const url = URL.createObjectURL(blob);
      const thumbEntry: PictureUrl = { url, state: "decoding" };
      const record: OverviewEntry = { kind: "thumb", entry: thumbEntry };
      overviewEntries.set(image, record);
      const decoder = new Image();
      thumbEntry.decoder = decoder;
      decoder.src = url;
      await decoder.decode();
      if (!disposed && overviewEntries.get(image) === record) thumbEntry.state = "ready";
      else revoke(thumbEntry);
    } catch {
      const current = overviewEntries.get(image);
      if (current?.kind === "thumb") revoke(current.entry);
      if (!disposed) overviewEntries.set(image, { kind: "same" });
    } finally {
      bitmap?.close();
    }
  };

  const scheduleOverview = () => {
    if (
      disposed ||
      overviewIdle !== null ||
      buildingThumbs >= MAX_CONCURRENT_THUMBS ||
      overviewQueue.size === 0
    )
      return;
    overviewIdle = requestIdleCallback(() => {
      overviewIdle = null;
      while (buildingThumbs < MAX_CONCURRENT_THUMBS && overviewQueue.size > 0) {
        const image = overviewQueue.values().next().value;
        if (!image) break;
        overviewQueue.delete(image);
        if (overviewEntries.has(image)) continue;
        buildingThumbs += 1;
        void buildOverviewThumb(image).finally(() => {
          buildingThumbs -= 1;
          scheduleOverview();
        });
      }
    });
  };

  const requestOverview = (image: Blob): string | null => {
    const existing = overviewEntries.get(image);
    if (existing?.kind === "thumb" && existing.entry.state === "ready" && existing.entry.url) {
      return existing.entry.url;
    }
    if (!existing) {
      overviewQueue.add(image);
      scheduleOverview();
    }
    return null;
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
      const thumbUrl = requestOverview(image);
      if (thumbUrl) return thumbUrl;
      const entry = entryFor(image);
      if (entry.state === "queued") queue.add(image);
      schedule();
      return entry.url!;
    },
    overviewPreparedUrl: (image: Blob): string | null => {
      const thumbUrl = requestOverview(image);
      if (thumbUrl) return thumbUrl;
      const entry = entries.get(image);
      return entry?.state === "ready" ? entry.url : null;
    },
    retain(images: ReadonlySet<Blob>, overviewOnly?: ReadonlySet<Blob>) {
      for (const [image, entry] of entries) {
        if (images.has(image)) continue;
        revoke(entry);
        entries.delete(image);
      }
      for (const [image, record] of overviewEntries) {
        if (images.has(image)) continue;
        if (record.kind === "thumb") revoke(record.entry);
        overviewEntries.delete(image);
      }
      for (const image of overviewQueue) {
        if (!images.has(image)) overviewQueue.delete(image);
      }
      if (overviewOnly) {
        for (const image of overviewOnly) {
          const record = overviewEntries.get(image);
          if (record?.kind === "thumb" && record.entry.state === "ready") {
            const full = entries.get(image);
            if (full) {
              revoke(full);
              entries.delete(image);
            }
          } else if (!record) {
            overviewQueue.add(image);
          }
        }
        scheduleOverview();
      }
      queue.clear();
      for (const image of images) {
        if (overviewOnly?.has(image)) {
          const record = overviewEntries.get(image);
          if (record?.kind === "thumb" && record.entry.state === "ready") continue;
        }
        const entry = entries.get(image);
        if (!entry || entry.state === "queued") queue.add(image);
      }
      schedule();
    },
    dispose() {
      disposed = true;
      if (idle !== null) cancelIdleCallback(idle);
      if (overviewIdle !== null) cancelIdleCallback(overviewIdle);
      idle = null;
      overviewIdle = null;
      queue.clear();
      overviewQueue.clear();
      for (const entry of entries.values()) revoke(entry);
      entries.clear();
      for (const record of overviewEntries.values()) {
        if (record.kind === "thumb") revoke(record.entry);
      }
      overviewEntries.clear();
    },
  };
}
