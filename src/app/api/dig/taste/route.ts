import { aiConfigured } from "@/lib/dig/ai";
import { digRoute, view } from "@/lib/dig/handler";
import { readTaste } from "@/lib/dig/library";
import { readLibrary, readState, updateState, withSpend } from "@/lib/dig/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Re-reads the saved library into a fresh taste map (after his notes change, or a failed read). */
export async function POST(request: Request) {
  return digRoute(request, async () => {
    if (!aiConfigured()) return Response.json({ error: "ANTHROPIC_API_KEY isn't set" }, { status: 503 });
    const [library, state] = await Promise.all([readLibrary(), readState()]);
    if (!library) return Response.json({ error: "Upload your taste file first" }, { status: 400 });
    const { taste, cost } = await readTaste(library, state.notes);
    const next = await updateState((s) => withSpend({ ...s, taste }, cost));
    return Response.json({ ...view(next), cost });
  });
}
