type PictureUrl = {
  url: string | null;
  state: "queued" | "decoding" | "ready" | "failed";
  decoder?: HTMLImageElement;
};

const MAX_CONCURRENT_DECODES = 4;

export function createPanePictureUrls() {
  const entries = new Map<Blob, PictureUrl>();
  const queue = new Set<Blob>();
  let idle: number | null = null;
  let decoding = 0;

  const revoke = (entry: PictureUrl) => {
    if (entry.url !== null) URL.revokeObjectURL(entry.url);
    entry.url = null;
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
    retain(images: ReadonlySet<Blob>) {
      for (const [image, entry] of entries) {
        if (images.has(image)) continue;
        revoke(entry);
        entries.delete(image);
      }
      queue.clear();
      for (const image of images) {
        const entry = entries.get(image);
        if (!entry || entry.state === "queued") queue.add(image);
      }
      schedule();
    },
    dispose() {
      if (idle !== null) cancelIdleCallback(idle);
      idle = null;
      queue.clear();
      for (const entry of entries.values()) revoke(entry);
      entries.clear();
    },
  };
}
