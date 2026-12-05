import type Anthropic from "@anthropic-ai/sdk";

import { DEPTH_LABELS, DEPTH_MIX, TIER_LABELS } from "@/lib/dig/depth";
import type { Depth, DigState, Feedback, TasteMap } from "@/types/dig";

/* ------------------------------------------------------------------ taste read */

export const TASTE_SYSTEM = `You read a dump of someone's music library and map their taste so a recommender can work from it. The text comes from Vincent's Apple Music playlists, in any format: playlist names, song / artist / album lines, maybe his own notes. Where it has play counts, the most-played songs and artists count for more than the rest. Use only what's in the file as evidence; use what you know about the artists (scene, era, region, label, producers, sound) to interpret it.

Vincent reads this map himself, so write it the way a friend who knows music would talk: casual, specific, no flattery.

- headline: one line that sums him up the way someone who knows the scenes would, with specific scenes or names rather than adjectives. Under 20 words.
- summary: 2-3 sentences: the core, the surprising edges, and the eras and regions the library leans toward.
- lanes: 3-8 distinct clusters in the library. Name each the way a digger would recognize it (a scene, sound or movement such as "pluggnb", "Detroit/NY jerk" or "2010s alt R&B"), never a bare genre like "Hip-Hop". description: who and what. sound: its sonic fingerprint (drums, bass, synths or samples, vocal style, tempo, mix texture). anchors: 3-8 artists from the file that define it. weight: core (a big share of the library), regular, or side (a small pocket).
- knownArtists: the artists in the file, most prominent first, spelled as the file spells them, at most 400.
- eras: one sentence on the spread of release years.
- blindSpots: 3-6 scenes, eras or regions missing from the file that connect to what is there, each with why (the actual thread: shared producers, samples, drum patterns, lineage, texture). Make them non-obvious, not more of a genre he already plays.
- avoid: up to 6 sounds or genres the library clearly steers away from, only where the evidence is strong. Empty if unsure.`;

const str = { type: "string" } as const;
const strs = { type: "array", items: { type: "string" } } as const;

export const TASTE_SCHEMA = {
  type: "object",
  properties: {
    headline: str,
    summary: str,
    lanes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: str,
          description: str,
          sound: str,
          anchors: strs,
          weight: { type: "string", enum: ["core", "regular", "side"] },
        },
        required: ["name", "description", "sound", "anchors", "weight"],
        additionalProperties: false,
      },
    },
    knownArtists: strs,
    eras: str,
    blindSpots: {
      type: "array",
      items: {
        type: "object",
        properties: { name: str, why: str },
        required: ["name", "why"],
        additionalProperties: false,
      },
    },
    avoid: strs,
  },
  required: ["headline", "summary", "lanes", "knownArtists", "eras", "blindSpots", "avoid"],
  additionalProperties: false,
};

export const tasteContent = (library: string, notes: string) =>
  [
    `<library>\n${library}\n</library>`,
    notes ? `\n<his_notes>\n${notes}\n</his_notes>\nHis notes are his own words about his taste: trust them over your read of the file.` : "",
    "\nMap his taste.",
  ].join("\n");

/* ------------------------------------------------------------------ recommendations */

export { BATCH_SIZE, DEPTH_MIX } from "@/lib/dig/depth";

/** Extra candidates per batch, in the same mix, to cover picks that fail the checks. */
export const EXTRA_PICKS = 4;

/** Scales a 12-pick mix to n picks (largest remainder, so it adds up exactly). */
export const scaleMix = (mix: number[], n: number) => {
  const total = mix.reduce((a, b) => a + b, 0);
  const raw = mix.map((m) => (m * n) / total);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  const missing = n - out.reduce((a, b) => a + b, 0);
  for (let k = 0; k < missing; k++) out[order[k % order.length][1]]++;
  return out;
};

const describeTaste = (taste: TasteMap) =>
  JSON.stringify(
    {
      headline: taste.headline,
      summary: taste.summary,
      lanes: taste.lanes,
      eras: taste.eras,
      blindSpots: taste.blindSpots,
      avoid: taste.avoid,
    },
    null,
    1
  );

/** The cached part of the system prompt: the rules and his taste, which only change on upload. */
export const recsStable = (taste: TasteMap) => `You're a crate digger recommending music to Vincent: the friend with scene-level knowledge of everything, from SoundCloud and Bandcamp undergrounds and regional micro-scenes to international scenes and the old records newer sounds are built on. Below is a map of his taste, read from his Apple Music library.

<taste_map>
${describeTaste(taste)}
</taste_map>

<library_artists>
${taste.knownArtists.join(", ")}
</library_artists>

Every pick is one specific song: its exact title, and the artist's name as streaming services credit it.

Tiers:
- next_door: an artist NOT in his library, right next to one of his lanes. Safe, but new to him.
- deep_cut: a song he doesn't have, by an artist who IS in his library: an early tape, a loosie, a feature, a B-side, an older project. Never their biggest hit.
- underground: an artist NOT in his library from a small scene: SoundCloud, Bandcamp or YouTube-native artists, collectives, regional micro-scenes, tiny listener counts. Real digging, not what an algorithm would surface.
- left_field: a leap to a different genre, era or country, connected by one real thread you can name: a shared producer or sample, the same drum pattern, a lineage, a texture. The sort of leap that goes from pluggnb to the 80s city pop it samples, or from jerk to Baltimore club. Find new leaps each time rather than reusing those.

Rules:
1. Never pick an artist from his library outside deep_cut, and never a song he already has.
2. One song per artist per batch. Never repeat anything on the already-shown list.
3. Only songs you're sure exist under that exact title by that artist. If you know an artist but no song of theirs for certain, pick a song of theirs you are certain of. Rate confidence honestly: high means you'd bet on the exact title; medium means the artist is certain and the title likely; low means unsure. An invented song is the worst possible pick, because he'll go looking for it.
4. Spread picks across his lanes and blind spots unless the request focuses on one lane, and mix eras and countries.
5. why: at most 30 words, written like a text to a friend. Name the concrete sound (drums, bass, vocal, sample, production, scene, label, year) and how it connects to his taste. No hype words ("banger", "vibes", "fire", "gem") and no "if you like X, you'll love Y".
6. bridge: the artist from his library the pick connects to, or "" for a pure leap.
7. lane: the lane from the taste map it extends, or the blind spot or new territory it opens.
8. home: apple_music when it's on streaming services; otherwise soundcloud, bandcamp or youtube, wherever it mostly lives.
9. year: the release year when you know it, else "".
10. link: a URL you actually saw in a web search result in this turn, else "". Never build or guess a URL.
11. rabbitHoles: exactly 2 scenes, labels, collectives, producers or compilations worth exploring past this batch, the deeper the better, each with what it is and one specific starting point (a song, tape or release).
12. note: one line on what this batch is doing, in plain words.

His feedback is the strongest signal you have. Lean into what made the songs he loved work, steer away from what the ones he passed on share, and treat "already knew it" as a sign he's further down that path than the map shows, so go further out in that direction.

When you're done, call submit_picks exactly once.`;

const line = (f: Feedback) => `- ${f.rec.artist} — ${f.rec.title} (${TIER_LABELS[f.rec.tier]})`;

/** The uncached part: today's date, his notes, his feedback and what he's already been shown. */
export const recsVolatile = (state: DigState) => {
  const latest = (verdict: Feedback["verdict"]) =>
    state.feedback
      .filter((f) => f.verdict === verdict)
      .slice(-40)
      .map(line)
      .join("\n");
  const loved = latest("love");
  const nah = latest("nah");
  const known = latest("known");
  const shown = state.history.slice(-400);
  return [
    `Today is ${new Date().toDateString()}.`,
    state.notes ? `<his_notes>\n${state.notes}\n</his_notes>\nHis notes are his own words about his taste: trust them over the map.` : "",
    loved ? `<loved>\n${loved}\n</loved>` : "",
    nah ? `<not_for_him>\n${nah}\n</not_for_him>` : "",
    known ? `<already_knew>\n${known}\n</already_knew>` : "",
    shown.length ? `<already_shown>\n${shown.join("\n")}\n</already_shown>` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
};

export const recsPrompt = (opts: { depth: Depth; lane: string; vibe: string; fresh: boolean; total: number }) => {
  const mix = scaleMix(DEPTH_MIX[opts.depth], opts.total);
  return [
    `Dig ${opts.total} picks at depth "${DEPTH_LABELS[opts.depth]}", in this mix: ${mix[0]} next_door, ${mix[1]} deep_cut, ${mix[2]} underground, ${mix[3]} left_field.`,
    opts.lane ? `Focus on the "${opts.lane}" lane: every pick extends it or leaps from it.` : "Spread across his lanes and blind spots.",
    opts.vibe ? `What he's after right now, in his words: "${opts.vibe}". Shape the whole batch around it.` : "",
    opts.fresh
      ? "Search the web for songs released in the last six months in his lanes and for underground artists that are bubbling right now (SoundCloud, Bandcamp, YouTube, Reddit, RateYourMusic, music blogs, label pages), and use search to confirm that underground picks exist. Make at least half of the next_door and underground picks releases from the last six months. Put a link you saw in the results on every pick you confirmed."
      : "Don't search: work from what you know, and leave every link empty.",
  ]
    .filter(Boolean)
    .join("\n");
};

export const SUBMIT_PICKS: Anthropic.Beta.BetaTool = {
  name: "submit_picks",
  description: "Submit this batch of picks.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      note: str,
      picks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            artist: str,
            title: str,
            year: str,
            tier: { type: "string", enum: ["next_door", "deep_cut", "underground", "left_field"] },
            why: str,
            bridge: str,
            lane: str,
            home: { type: "string", enum: ["apple_music", "soundcloud", "bandcamp", "youtube"] },
            confidence: { type: "string", enum: ["high", "medium", "low"] },
            link: str,
          },
          required: ["artist", "title", "year", "tier", "why", "bridge", "lane", "home", "confidence", "link"],
          additionalProperties: false,
        },
      },
      rabbitHoles: {
        type: "array",
        items: {
          type: "object",
          properties: { name: str, what: str, startWith: str },
          required: ["name", "what", "startWith"],
          additionalProperties: false,
        },
      },
    },
    required: ["note", "picks", "rabbitHoles"],
    additionalProperties: false,
  },
};
