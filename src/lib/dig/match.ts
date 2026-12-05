/**
 * Name matching for /dig: is an artist already in the library, is a song already in it, and
 * does an Apple Music result match a pick. Everything compares normalized text (lowercase,
 * no accents, punctuation as spaces) on word boundaries, so "Ye" doesn't match "yeah".
 */

export const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\$/g, "s")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A title without its "(feat. …)", "[Remix]" or " - Sped Up" tail, for comparing. */
export const baseTitle = (title: string) =>
  normalize(
    title
      .replace(/\s*[([][^)\]]*(feat|ft\.?|with|prod|remix|version|edit|sped|slowed|remaster)[^)\]]*[)\]]/gi, "")
      .replace(/\s+-\s+.*(remix|version|edit|sped|slowed|remaster).*$/i, "")
  );

/** The main artist, without "feat." guests. */
export const mainArtist = (artist: string) => normalize(artist.split(/\s+(?:feat\.?|ft\.?|featuring|with|x)\s+/i)[0] ?? artist);

/** Whether `needle` occurs in `haystack` as whole words. Both already normalized. */
export const hasWords = (haystack: string, needle: string) => {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
};

/** The library, normalized once, line by line and whole. */
export interface LibraryIndex {
  whole: string;
  lines: string[];
  artists: Set<string>;
}

export const indexLibrary = (text: string, knownArtists: string[] = []): LibraryIndex => {
  const lines = text.split(/\r?\n/).map(normalize).filter(Boolean);
  return {
    whole: lines.join(" \n "),
    lines,
    artists: new Set(knownArtists.map(mainArtist).filter(Boolean)),
  };
};

/**
 * Whether the library has this artist. Names under three characters only count when the
 * model listed them, since "ye" or "dj" would match all over a playlist dump.
 */
export const knowsArtist = (index: LibraryIndex, artist: string) => {
  const name = mainArtist(artist);
  if (!name) return false;
  if (index.artists.has(name)) return true;
  return name.length >= 3 && hasWords(index.whole, name);
};

/**
 * Whether the library already has this song: the title and artist on one line, or a title
 * long and specific enough (12+ characters) that it can't be a coincidence.
 */
export const knowsSong = (index: LibraryIndex, artist: string, title: string) => {
  const name = mainArtist(artist);
  const song = baseTitle(title);
  if (!song) return false;
  if (song.length >= 12 && hasWords(index.whole, song)) return true;
  return index.lines.some((line) => hasWords(line, song) && (!name || hasWords(line, name)));
};

/** A stable key for "this artist, this song", used for history and de-duplication. */
export const songKey = (artist: string, title: string) => `${mainArtist(artist)} — ${baseTitle(title)}`;

/** Loose artist match between a pick and an Apple Music credit ("A & B", "A, B" or "A feat. B"). */
export const sameArtist = (pick: string, credit: string) => {
  const a = mainArtist(pick);
  const b = normalize(credit);
  if (!a || !b) return false;
  return a === b || hasWords(b, a) || hasWords(a, mainArtist(credit));
};

/** Loose title match: equal once tails are dropped, or one is the other plus a subtitle. */
export const sameTitle = (pick: string, found: string) => {
  const a = baseTitle(pick);
  const b = baseTitle(found);
  if (!a || !b) return false;
  return a === b || (a.length >= 4 && b.startsWith(`${a} `)) || (b.length >= 4 && a.startsWith(`${b} `));
};
