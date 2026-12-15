import { initializeGT } from "gt-react/testing";
import { vi } from "vite-plus/test";

initializeGT({ defaultLocale: "en" });

vi.mock("gt-react", async (importOriginal) => {
  const gt = await importOriginal<typeof import("gt-react")>();
  const value = (part: unknown) =>
    part !== null && typeof part === "object" ? String(Object.values(part)[0]) : String(part);
  const sourceGT = (text: unknown, ...rest: unknown[]): unknown => {
    if (typeof text === "string") {
      const vars = rest[0] as Record<string, unknown> | undefined;
      return text.replace(/\{(\w+)\}/g, (match, key: string) =>
        vars && key in vars ? String(vars[key]) : match,
      );
    }
    if (Array.isArray(text)) {
      return text.reduce(
        (out: string, chunk: string, index) =>
          out + chunk + (index < rest.length ? value(rest[index]) : ""),
        "",
      );
    }
    return sourceGT;
  };
  return {
    ...gt,
    T: ({ children }: { children: React.ReactNode }) => children,
    useGT: () => sourceGT,
    useMessages: () => gt.mSource,
    useLocale: () => "en",
  };
});
