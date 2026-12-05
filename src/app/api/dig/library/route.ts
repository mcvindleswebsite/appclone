import { aiConfigured } from "@/lib/dig/ai";
import { compactAppleExport } from "@/lib/dig/appleExport";
import { digRoute, str, view } from "@/lib/dig/handler";
import { describeLibrary, MAX_LIBRARY_CHARS, readTaste, tidy } from "@/lib/dig/library";
import { deleteLibrary, readLibrary, readState, updateState, withSpend, writeLibrary } from "@/lib/dig/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Raw text accepted per upload, before duplicate lines are dropped. */
const MAX_UPLOAD_CHARS = 3_000_000;

/**
 * Saves his taste file and reads it into a taste map. Body: { text, name, append } — `append`
 * adds to the library instead of replacing it. The file is saved even if the read fails, and
 * the response then carries `error` so the page can offer a re-read.
 */
export async function POST(request: Request) {
  return digRoute(request, async () => {
    const body = (await request.json().catch(() => null)) as { text?: unknown; name?: unknown; append?: unknown } | null;
    const text = typeof body?.text === "string" ? body.text.slice(0, MAX_UPLOAD_CHARS) : "";
    if (!text.trim()) return Response.json({ error: "That file is empty" }, { status: 400 });
    if (!aiConfigured()) return Response.json({ error: "ANTHROPIC_API_KEY isn't set" }, { status: 503 });

    const append = body?.append === true;
    const [before, state] = await Promise.all([append ? readLibrary() : "", readState()]);
    // A pasted Apple Music export gets the same cut-down the page gives uploaded ones.
    const upload = compactAppleExport(text) ?? text;
    const library = tidy(append && before ? `${before}\n\n${upload}` : upload);
    // Characters for the model's budget; bytes for Upstash's 1MB request limit (titles in Japanese are 3 bytes a character).
    if (library.length > MAX_LIBRARY_CHARS || Buffer.byteLength(library) > 950_000) {
      const k = Math.round(library.length / 1000);
      return Response.json(
        { error: `That's ${k}K characters even after dropping repeats; the limit is ${MAX_LIBRARY_CHARS / 1000}K. Upload fewer playlists at a time.` },
        { status: 413 }
      );
    }
    const sources = [...(append && state.library ? state.library.sources : []), str(body?.name, 120) || "Pasted"];
    await writeLibrary(library);
    await updateState((s) => ({ ...s, library: describeLibrary(library, sources) }));

    try {
      const { taste, cost } = await readTaste(library, state.notes);
      const next = await updateState((s) => withSpend({ ...s, taste }, cost));
      return Response.json({ ...view(next), cost });
    } catch (error) {
      const cost = (error as { cost?: unknown }).cost;
      const next = await updateState((s) => (typeof cost === "number" ? withSpend(s, cost) : s));
      return Response.json({ ...view(next), error: "Saved your library, but reading your taste failed — try Re-read" });
    }
  });
}

/** Clears the library and taste map. Feedback and pick history stay. */
export async function DELETE(request: Request) {
  return digRoute(request, async () => {
    await deleteLibrary();
    const next = await updateState((s) => ({ ...s, library: null, taste: null }));
    return Response.json(view(next));
  });
}
