/** /dig: a music recommender built on Vincent's Apple Music taste file. */

/**
 * How far a pick sits from what he already plays:
 * - next_door: new artists right next to his core sound
 * - deep_cut: songs he doesn't have from artists he does
 * - underground: small scenes, SoundCloud and Bandcamp, tiny listener counts
 * - left_field: leaps across genre, era or country, held together by one real thread
 */
export type Tier = "next_door" | "deep_cut" | "underground" | "left_field";
export const TIERS: Tier[] = ["next_door", "deep_cut", "underground", "left_field"];

/** The depth dial: 0 sticks close to his library, 3 goes as far out as it can. */
export type Depth = 0 | 1 | 2 | 3;

export type Quality = "best" | "quick";

/** Where the model thinks the song mostly lives. */
export type Home = "apple_music" | "soundcloud" | "bandcamp" | "youtube";

export type Confidence = "high" | "medium" | "low";

export interface TasteLane {
  name: string;
  description: string;
  /** What it sounds like: drums, textures, vocals, tempo. */
  sound: string;
  /** Artists from his library that define the lane. */
  anchors: string[];
  weight: "core" | "regular" | "side";
}

export interface TasteMap {
  /** One line, how a friend would sum up his taste. */
  headline: string;
  summary: string;
  lanes: TasteLane[];
  /** Every artist the file mentions. */
  knownArtists: string[];
  eras: string;
  /** Scenes he's never touched that he'd probably like. */
  blindSpots: { name: string; why: string }[];
  /** What the library clearly steers away from. */
  avoid: string[];
  builtAt: number;
}

export interface LibraryMeta {
  /** File names (or "Pasted"), in upload order. */
  sources: string[];
  chars: number;
  lines: number;
  updatedAt: number;
}

/** What the iTunes catalog says about a pick. */
export interface Verification {
  /**
   * found: this exact song is on Apple Music; artist_only: the artist is, this title isn't;
   * not_found: nothing on Apple Music; unchecked: the lookup failed (rate limit or outage).
   */
  status: "found" | "artist_only" | "not_found" | "unchecked";
  appleUrl?: string;
  artistUrl?: string;
  previewUrl?: string;
  artwork?: string;
  album?: string;
  year?: string;
  /** Title and artist as Apple Music spells them, when found. */
  title?: string;
  artist?: string;
}

export interface Rec {
  id: string;
  artist: string;
  title: string;
  year: string;
  tier: Tier;
  why: string;
  /** An artist from his library the pick connects to; empty when it's a pure leap. */
  bridge: string;
  lane: string;
  home: Home;
  confidence: Confidence;
  /** A page the model found with web search (fresh mode only). */
  link: string;
  verify: Verification;
}

export interface RabbitHole {
  name: string;
  what: string;
  startWith: string;
}

export interface DigRequest {
  depth: Depth;
  /** A lane name from the taste map, or "" for all of them. */
  lane: string;
  vibe: string;
  fresh: boolean;
  quality: Quality;
}

export interface Batch {
  id: string;
  at: number;
  request: DigRequest;
  note: string;
  recs: Rec[];
  rabbitHoles: RabbitHole[];
  cost: number;
  /** Web searches the batch used (fresh mode). */
  searches: number;
}

export type Verdict = "love" | "nah" | "known";

export interface Feedback {
  rec: Rec;
  verdict: Verdict;
  at: number;
}

export interface DigState {
  library: LibraryMeta | null;
  taste: TasteMap | null;
  /** His own notes on his taste ("hate country", "into jerk lately"). */
  notes: string;
  feedback: Feedback[];
  /** Every pick shown so far, as "artist — title", so nothing repeats. */
  history: string[];
  lastBatch: Batch | null;
  spend: { month: string; total: number; calls: number };
}
