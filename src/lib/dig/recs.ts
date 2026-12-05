import { DIG_MODEL, DIG_QUICK_MODEL, runSubmit } from "@/lib/dig/ai";
import { verify } from "@/lib/dig/itunes";
import { indexLibrary, knowsArtist, knowsSong, mainArtist, songKey } from "@/lib/dig/match";
import { BATCH_SIZE, DEPTH_MIX, EXTRA_PICKS, recsPrompt, recsStable, recsVolatile, scaleMix, SUBMIT_PICKS } from "@/lib/dig/prompts";
import { TIERS, type Batch, type Confidence, type DigRequest, type DigState, type Home, type Rec, type Tier } from "@/types/dig";

/** Searches allowed per batch in fresh mode. */
const FRESH_SEARCHES = 6;
/** Apple lookups run this many at a time (Apple allows about 20 a minute). */
const VERIFY_AT_ONCE = 4;

interface RawPick {
  artist: string;
  title: string;
  year: string;
  tier: Tier;
  why: string;
  bridge: string;
  lane: string;
  home: Home;
  confidence: Confidence;
  link: string;
}

interface RawBatch {
  note: string;
  picks: RawPick[];
  rabbitHoles: { name: string; what: string; startWith: string }[];
}

export class NoPicks extends Error {
  constructor(public cost: number) {
    super("No picks");
  }
}

const clip = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const httpsUrl = (v: unknown) => {
  const s = clip(v, 500);
  try {
    return new URL(s).protocol === "https:" ? s : "";
  } catch {
    return "";
  }
};

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * Whether a checked pick is good enough to show. A song Apple Music has, or a lookup that
 * failed, always is. A song Apple doesn't have stays only when it plausibly lives somewhere else:
 * a link from a search, or the model placing it on SoundCloud, Bandcamp or YouTube with some
 * confidence. One the model put on Apple Music that isn't there is most likely made up.
 */
export const passes = (rec: Rec) => {
  if (rec.verify.status !== "not_found") return true;
  if (rec.link) return true;
  if (rec.confidence === "low" || rec.home === "apple_music") return false;
  return rec.tier === "underground" || rec.tier === "left_field" || rec.confidence === "high";
};

/**
 * Turns the model's raw picks into candidates: drops repeats, a second song by one artist,
 * and songs already in the library, and fixes tiers the library contradicts (a "new" artist
 * he already has is a deep cut; a "deep cut" by someone he doesn't have is next door).
 */
export const toCandidates = (raw: RawPick[], state: DigState, library: string, fresh: boolean): Rec[] => {
  const index = indexLibrary(library, state.taste?.knownArtists ?? []);
  const shown = new Set(state.history);
  const artists = new Set<string>();
  const out: Rec[] = [];
  for (const p of raw) {
    const artist = clip(p.artist, 120);
    const title = clip(p.title, 160);
    if (!artist || !title) continue;
    const who = mainArtist(artist);
    if (artists.has(who) || shown.has(songKey(artist, title)) || knowsSong(index, artist, title)) continue;
    const known = knowsArtist(index, artist);
    let tier = oneOf(p.tier, TIERS, "next_door");
    if (known) tier = "deep_cut";
    else if (tier === "deep_cut") tier = "next_door";
    artists.add(who);
    out.push({
      id: newId(),
      artist,
      title,
      year: clip(p.year, 4).replace(/\D/g, ""),
      tier,
      why: clip(p.why, 400),
      bridge: clip(p.bridge, 120),
      lane: clip(p.lane, 80),
      home: oneOf(p.home, ["apple_music", "soundcloud", "bandcamp", "youtube"] as const, "apple_music"),
      confidence: oneOf(p.confidence, ["high", "medium", "low"] as const, "medium"),
      link: fresh ? httpsUrl(p.link) : "",
      verify: { status: "unchecked" },
    });
  }
  return out;
};

/**
 * Orders candidates so each tier's quota is tried first, then the rest in the model's order,
 * and checks them against Apple Music a few at a time until the batch is full.
 */
export const pick = async (candidates: Rec[], quotas: number[], size: number, check = verify): Promise<Rec[]> => {
  const first: Rec[] = [];
  TIERS.forEach((tier, i) => first.push(...candidates.filter((c) => c.tier === tier).slice(0, quotas[i])));
  const order = [...first, ...candidates.filter((c) => !first.includes(c))];

  const kept: Rec[] = [];
  let cursor = 0;
  while (cursor < order.length && kept.length < size) {
    const wave = order.slice(cursor, cursor + Math.min(VERIFY_AT_ONCE, size - kept.length));
    cursor += wave.length;
    const checked = await Promise.all(wave.map(async (rec) => ({ ...rec, verify: await check(rec.artist, rec.title) })));
    kept.push(...checked.filter(passes));
  }
  // Back in tier order, so the page reads from closest to furthest out.
  return kept
    .map((rec) => (rec.verify.status === "found" && !rec.year && rec.verify.year ? { ...rec, year: rec.verify.year } : rec))
    .sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
};

/** One batch: the model digs, the library and history filter, Apple Music checks. */
export const dig = async (state: DigState, library: string, request: DigRequest): Promise<Batch> => {
  if (!state.taste) throw new Error("No taste map");
  const total = BATCH_SIZE + EXTRA_PICKS;
  const { data, cost, searches } = await runSubmit<RawBatch>({
    stable: recsStable(state.taste),
    volatile: recsVolatile(state),
    prompt: recsPrompt({ ...request, total }),
    tool: SUBMIT_PICKS,
    effort: "medium",
    searches: request.fresh ? FRESH_SEARCHES : 0,
    model: request.quality === "quick" ? DIG_QUICK_MODEL : DIG_MODEL,
  });
  if (!data || !Array.isArray(data.picks)) throw new NoPicks(cost);

  const candidates = toCandidates(data.picks, state, library, request.fresh);
  const recs = await pick(candidates, scaleMix(DEPTH_MIX[request.depth], BATCH_SIZE), BATCH_SIZE);
  if (!recs.length) throw new NoPicks(cost);

  return {
    id: newId(),
    at: Date.now(),
    request,
    note: clip(data.note, 300),
    recs,
    rabbitHoles: (Array.isArray(data.rabbitHoles) ? data.rabbitHoles : []).slice(0, 3).map((h) => ({
      name: clip(h.name, 100),
      what: clip(h.what, 400),
      startWith: clip(h.startWith, 200),
    })),
    cost,
    searches,
  };
};
