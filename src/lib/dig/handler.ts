import { requireSession } from "@/lib/inbox/auth";
import { aiError } from "@/lib/dig/ai";
import { NoPicks } from "@/lib/dig/recs";
import { StoreMissing, updateState, withSpend } from "@/lib/dig/store";
import type { DigState } from "@/types/dig";

/** What the page gets: the state without the full pick history (it only needs the count). */
export type DigView = Omit<DigState, "history"> & { historyCount: number };

export const view = (state: DigState): DigView => {
  const { history, ...rest } = state;
  return { ...rest, historyCount: history.length };
};

/**
 * Runs a /dig request for a logged-in caller (the shared mcvindle.com login), mapping store and
 * AI failures to JSON errors. A call that failed after spending (a decline, no picks) still
 * adds its cost to the month's total.
 */
export const digRoute = async (request: Request, run: () => Promise<Response>) => {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    return await run();
  } catch (error) {
    const cost = (error as { cost?: unknown }).cost;
    if (typeof cost === "number" && cost > 0) await updateState((s) => withSpend(s, cost)).catch(() => null);
    if (error instanceof StoreMissing) return Response.json({ error: "Upstash isn't connected, so /dig has nowhere to save" }, { status: 503 });
    if (error instanceof NoPicks) return Response.json({ error: "The dig came back empty — try again" }, { status: 502 });
    return aiError(error) ?? Response.json({ error: "Something went wrong — try again" }, { status: 502 });
  }
};

export const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max).trim() : "");
