import { digRoute, str, view } from "@/lib/dig/handler";
import { readState, updateState } from "@/lib/dig/store";

export const dynamic = "force-dynamic";

/** Everything /dig shows: the library summary, the taste map, feedback, the last batch, spend. */
export async function GET(request: Request) {
  return digRoute(request, async () => Response.json(view(await readState())));
}

/** Saves his own notes on his taste. Body: { notes }. */
export async function PATCH(request: Request) {
  return digRoute(request, async () => {
    const body = (await request.json().catch(() => null)) as { notes?: unknown } | null;
    const state = await updateState((s) => ({ ...s, notes: str(body?.notes, 2000) }));
    return Response.json(view(state));
  });
}
