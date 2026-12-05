import { askJson, DIG_MODEL } from "@/lib/dig/ai";
import { TASTE_SCHEMA, TASTE_SYSTEM, tasteContent } from "@/lib/dig/prompts";
import type { LibraryMeta, TasteMap } from "@/types/dig";

/**
 * The most library text kept, after duplicate lines are dropped: about 150K tokens, which fits
 * the taste read with room to spare and stays under Upstash's request limit.
 */
export const MAX_LIBRARY_CHARS = 600_000;

/**
 * Tidies an upload: Windows line endings, trailing spaces, runs of blank lines, and any song
 * line repeated across playlists (headers and short lines are kept, since they give structure).
 */
export const tidy = (text: string) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const key = line.trim().toLowerCase();
    if (!key) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (key.length > 12 && seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out.join("\n").trim();
};

export const describeLibrary = (text: string, sources: string[]): LibraryMeta => ({
  sources,
  chars: text.length,
  lines: text ? text.split("\n").filter((l) => l.trim()).length : 0,
  updatedAt: Date.now(),
});

const clip = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const clipList = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? v.map((s) => clip(s, max)).filter(Boolean).slice(0, n) : [];

/** Reads the library and maps his taste; one call on Opus. */
export const readTaste = async (library: string, notes: string): Promise<{ taste: TasteMap; cost: number }> => {
  const { data, cost } = await askJson<Omit<TasteMap, "builtAt">>({
    system: TASTE_SYSTEM,
    content: tasteContent(library, notes),
    schema: TASTE_SCHEMA,
    effort: "medium",
    model: DIG_MODEL,
  });
  const taste: TasteMap = {
    headline: clip(data.headline, 200),
    summary: clip(data.summary, 800),
    lanes: (Array.isArray(data.lanes) ? data.lanes : []).slice(0, 8).map((l) => ({
      name: clip(l.name, 60),
      description: clip(l.description, 400),
      sound: clip(l.sound, 400),
      anchors: clipList(l.anchors, 8, 80),
      weight: l.weight === "core" || l.weight === "side" ? l.weight : "regular",
    })),
    knownArtists: clipList(data.knownArtists, 400, 80),
    eras: clip(data.eras, 300),
    blindSpots: (Array.isArray(data.blindSpots) ? data.blindSpots : [])
      .slice(0, 6)
      .map((b) => ({ name: clip(b.name, 80), why: clip(b.why, 300) })),
    avoid: clipList(data.avoid, 6, 80),
    builtAt: Date.now(),
  };
  return { taste, cost };
};
