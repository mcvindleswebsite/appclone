import { aiConfigured } from "@/lib/dig/ai";
import { digRoute, str, view } from "@/lib/dig/handler";
import { songKey } from "@/lib/dig/match";
import { dig } from "@/lib/dig/recs";
import { readLibrary, readState, updateState, withSpend } from "@/lib/dig/store";
import type { Depth, DigRequest } from "@/types/dig";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const readRequest = (body: Record<string, unknown> | null, lanes: string[]): DigRequest => {
  const depth = [0, 1, 2, 3].includes(Number(body?.depth)) ? (Number(body?.depth) as Depth) : 1;
  const lane = str(body?.lane, 80);
  return {
    depth,
    lane: lanes.includes(lane) ? lane : "",
    vibe: str(body?.vibe, 300),
    fresh: body?.fresh === true,
    quality: body?.quality === "quick" ? "quick" : "best",
  };
};

/**
 * Digs one batch of 12 picks. Body: { depth (0-3), lane, vibe, fresh, quality }. Every pick
 * shown joins the history so it never comes back; the batch is kept as the page's last batch.
 */
export async function POST(request: Request) {
  return digRoute(request, async () => {
    if (!aiConfigured()) return Response.json({ error: "ANTHROPIC_API_KEY isn't set" }, { status: 503 });
    const [state, library] = await Promise.all([readState(), readLibrary()]);
    if (!state.taste) return Response.json({ error: "Upload your taste file first" }, { status: 400 });

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const batch = await dig(state, library, readRequest(body, state.taste.lanes.map((l) => l.name)));
    const next = await updateState((s) =>
      withSpend({ ...s, lastBatch: batch, history: [...s.history, ...batch.recs.map((r) => songKey(r.artist, r.title))] }, batch.cost)
    );
    return Response.json({ ...view(next), batch });
  });
}
