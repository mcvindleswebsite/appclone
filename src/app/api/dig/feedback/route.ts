import { digRoute, view } from "@/lib/dig/handler";
import { songKey } from "@/lib/dig/match";
import { updateState } from "@/lib/dig/store";
import { TIERS, type Rec, type Verdict } from "@/types/dig";

export const dynamic = "force-dynamic";

const VERDICTS: Verdict[] = ["love", "nah", "known"];

const isRec = (v: unknown): v is Rec => {
  const r = v as Partial<Rec> | null;
  return (
    !!r &&
    typeof r.id === "string" &&
    typeof r.artist === "string" &&
    typeof r.title === "string" &&
    TIERS.includes(r.tier as Rec["tier"]) &&
    !!r.verify &&
    typeof r.verify === "object"
  );
};

/** Clips every string in a pick so a stored one can't grow the state without bound. */
const trimRec = (rec: Rec): Rec => JSON.parse(JSON.stringify(rec, (_k, v: unknown) => (typeof v === "string" ? v.slice(0, 500) : v))) as Rec;

/**
 * Rates a pick. Body: { rec, verdict } with verdict love | nah | known, or null to take a
 * rating back. Ratings shape every later batch; loved picks make up the Saved list.
 */
export async function POST(request: Request) {
  return digRoute(request, async () => {
    const body = (await request.json().catch(() => null)) as { rec?: unknown; verdict?: unknown } | null;
    if (!isRec(body?.rec)) return Response.json({ error: "Not a pick" }, { status: 400 });
    const rec = trimRec(body.rec);
    const verdict = VERDICTS.find((v) => v === body?.verdict) ?? null;
    const key = songKey(rec.artist, rec.title);
    const next = await updateState((s) => {
      const feedback = s.feedback.filter((f) => f.rec.id !== rec.id && songKey(f.rec.artist, f.rec.title) !== key);
      return { ...s, feedback: verdict ? [...feedback, { rec, verdict, at: Date.now() }] : feedback };
    });
    return Response.json(view(next));
  });
}
