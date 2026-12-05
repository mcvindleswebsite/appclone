import { DEPTH_LABELS, DEPTH_MIX } from "@/lib/dig/depth";
import type { DigView } from "@/lib/dig/handler";
import type { Depth, Home, Rec, Tier } from "@/types/dig";

export type { DigView };

/** JSON fetch against /api/dig that throws the server's error message (and its status). */
export const digFetch = async <T,>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> => {
  const { json, ...rest } = init ?? {};
  const response = await fetch(path, {
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json" } } : {}),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw Object.assign(new Error(data.error ?? "Something went wrong"), { status: response.status });
  return data;
};

export const TIER_INFO: Record<Tier, { label: string; blurb: string }> = {
  next_door: { label: "Next door", blurb: "New artists right next to what you play" },
  deep_cut: { label: "Deep cut", blurb: "Songs you don't have from artists you do" },
  underground: { label: "Underground", blurb: "Small scenes, SoundCloud and Bandcamp" },
  left_field: { label: "Left field", blurb: "A leap to another genre, era or country" },
};

export const DEPTHS = ([0, 1, 2, 3] as Depth[]).map((depth) => ({ depth, label: DEPTH_LABELS[depth], mix: DEPTH_MIX[depth] }));

const q = (rec: Pick<Rec, "artist" | "title">) => encodeURIComponent(`${rec.artist} ${rec.title}`);

export const SEARCHES: Record<Home, { label: string; url: (rec: Pick<Rec, "artist" | "title">) => string }> = {
  apple_music: { label: "Apple Music", url: (r) => `https://music.apple.com/us/search?term=${q(r)}` },
  soundcloud: { label: "SoundCloud", url: (r) => `https://soundcloud.com/search?q=${q(r)}` },
  youtube: { label: "YouTube", url: (r) => `https://www.youtube.com/results?search_query=${q(r)}` },
  bandcamp: { label: "Bandcamp", url: (r) => `https://bandcamp.com/search?q=${q(r)}` },
};

/** Where to look for a pick Apple Music doesn't have: its likely home first, then the rest. */
export const searchOrder = (home: Home): Home[] => {
  const rest: Home[] = ["soundcloud", "youtube", "bandcamp"];
  return home === "apple_music" ? rest : [home, ...rest.filter((h) => h !== home)];
};

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
};

/** Only https links reach an href: picks come back from the model and the store. */
export const safeHref = (url?: string) => {
  if (!url) return undefined;
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
};

/** This month's spend; the stored total belongs to an earlier month until the next call resets it. */
export const monthSpend = (spend: DigView["spend"]) =>
  spend.month === new Date().toISOString().slice(0, 7) ? spend : { ...spend, total: 0, calls: 0 };

export const money = (dollars: number) => (dollars < 0.01 && dollars > 0 ? "<$0.01" : `$${dollars.toFixed(2)}`);
