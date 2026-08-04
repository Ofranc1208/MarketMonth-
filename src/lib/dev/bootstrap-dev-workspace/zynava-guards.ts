import { normalizeWebsiteUrl } from "@/engine/discovery/normalize-url";

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function isZynavaUrl(url: string): boolean {
  try {
    const host = new URL(normalizeWebsiteUrl(url)).hostname.replace(/^www\./, "");
    return host === "zynava.com";
  } catch {
    return /zynava\.com/i.test(url);
  }
}
