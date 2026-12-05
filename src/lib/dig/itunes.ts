import { createHash } from "node:crypto";

import { redis } from "@/lib/bet/store";
import { sameArtist, sameTitle } from "@/lib/dig/match";
import type { Verification } from "@/types/dig";

interface ItunesSong {
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  trackViewUrl?: string;
  artistViewUrl?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  releaseDate?: string;
}

/** Lookups are cached for a month: a song's catalog status rarely changes, and Apple rate-limits. */
const CACHE_SECONDS = 30 * 24 * 60 * 60;
const cacheKey = (artist: string, title: string) =>
  `vindle_dig_itunes:${createHash("sha1").update(`${artist}\n${title}`.toLowerCase()).digest("hex")}`;

const search = async (term: string): Promise<ItunesSong[]> => {
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=15&country=US&term=${encodeURIComponent(term)}`;
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`iTunes ${response.status}`);
  const data = (await response.json()) as { results?: ItunesSong[] };
  return data.results ?? [];
};

/** Cleans Apple's tracking parameter off a music.apple.com link. */
const cleanUrl = (url?: string) => url?.replace(/([?&])uo=\d+&?/, "$1").replace(/[?&]$/, "");

/**
 * Checks one pick against the iTunes catalog (keyless). An exact song match comes back with
 * its Apple Music link, a 30-second preview and artwork; an artist match alone with the
 * artist's page. A failed lookup is "unchecked", never "not_found".
 */
export const verify = async (artist: string, title: string): Promise<Verification> => {
  const key = cacheKey(artist, title);
  const cached = await redis(["GET", key]).catch(() => null);
  if (typeof cached?.result === "string") return JSON.parse(cached.result) as Verification;

  // One search per pick: Apple allows roughly 20 a minute, and a batch checks 12-16 picks.
  let results: ItunesSong[];
  try {
    results = await search(`${artist} ${title}`);
  } catch {
    return { status: "unchecked" };
  }

  const song = results.find((r) => sameArtist(artist, r.artistName ?? "") && sameTitle(title, r.trackName ?? ""));
  let result: Verification;
  if (song) {
    result = {
      status: "found",
      appleUrl: cleanUrl(song.trackViewUrl),
      artistUrl: cleanUrl(song.artistViewUrl),
      previewUrl: song.previewUrl,
      artwork: song.artworkUrl100?.replace("100x100bb", "300x300bb"),
      album: song.collectionName,
      year: song.releaseDate?.slice(0, 4),
      title: song.trackName,
      artist: song.artistName,
    };
  } else {
    const byArtist = results.find((r) => sameArtist(artist, r.artistName ?? ""));
    result = byArtist
      ? { status: "artist_only", artistUrl: cleanUrl(byArtist.artistViewUrl), artist: byArtist.artistName }
      : { status: "not_found" };
  }
  await redis(["SET", key, JSON.stringify(result), "EX", CACHE_SECONDS]).catch(() => null);
  return result;
};
