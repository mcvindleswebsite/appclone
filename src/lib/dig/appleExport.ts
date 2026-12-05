/**
 * Apple Music's (and iTunes') File > Library > Export Playlist writes UTF-16 text with ~30
 * tab-separated columns per song: size, bit rate, file location and so on. Only a handful say
 * anything about taste, so those exports are cut down to one short line per song before upload.
 * Anything else (a list Claude wrote, a pasted playlist) passes through untouched.
 */

/** Decodes a file the way it was written: UTF-16 (with a BOM, or full of zero bytes) or UTF-8. */
export const decodeText = (bytes: Uint8Array) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  // No BOM but every other byte zero in the first stretch: UTF-16 little-endian without a BOM.
  const sample = bytes.subarray(0, 200);
  let zeros = 0;
  for (let i = 1; i < sample.length; i += 2) if (sample[i] === 0) zeros++;
  if (sample.length > 20 && zeros > sample.length / 4) return new TextDecoder("utf-16le").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
};

const KEEP = ["Name", "Artist", "Album", "Genre", "Year", "Plays"] as const;

/** One line per song ("Song | Artist | Album | Year | Genre | 34 plays"), or null when it isn't an export. */
export const compactAppleExport = (text: string): string | null => {
  const lines = text.split(/\r\n?|\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const header = lines[0].split("\t").map((h) => h.trim());
  if (!header.includes("Name") || !header.includes("Artist") || header.length < 5) return null;
  const col = Object.fromEntries(KEEP.map((k) => [k, header.indexOf(k)])) as Record<(typeof KEEP)[number], number>;
  const cell = (cells: string[], k: (typeof KEEP)[number]) => (col[k] >= 0 ? (cells[col[k]] ?? "").trim() : "");

  const out = ["Song | Artist | Album | Year | Genre | Plays"];
  for (const line of lines.slice(1)) {
    const cells = line.split("\t");
    const name = cell(cells, "Name");
    const artist = cell(cells, "Artist");
    if (!name && !artist) continue;
    const plays = Number(cell(cells, "Plays")) || 0;
    out.push(
      [name, artist, cell(cells, "Album"), cell(cells, "Year"), cell(cells, "Genre"), plays ? `${plays} plays` : ""]
        .join(" | ")
        .replace(/(\s\|\s)+$/, "")
    );
  }
  return out.join("\n");
};
