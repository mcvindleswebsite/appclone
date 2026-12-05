import { redis } from "@/lib/bet/store";
import type { DigState } from "@/types/dig";

/**
 * /dig data in Upstash: the library text on its own key (it can be most of a megabyte), and
 * everything else in one state document.
 */
const LIBRARY_KEY = "vindle_dig_library";
const STATE_KEY = "vindle_dig_state";

/** The most picks kept for "don't repeat these"; the prompt sees the latest few hundred. */
export const HISTORY_KEEP = 2000;
export const FEEDBACK_KEEP = 1000;

export const EMPTY_STATE: DigState = {
  library: null,
  taste: null,
  notes: "",
  feedback: [],
  history: [],
  lastBatch: null,
  spend: { month: "", total: 0, calls: 0 },
};

export class StoreMissing extends Error {}

const need = <T>(reply: T | null): T => {
  if (!reply) throw new StoreMissing("Store not configured");
  return reply;
};

export const readState = async (): Promise<DigState> => {
  const reply = need(await redis(["GET", STATE_KEY]));
  const stored = typeof reply.result === "string" ? (JSON.parse(reply.result) as Partial<DigState>) : {};
  return { ...EMPTY_STATE, ...stored };
};

export const writeState = async (state: DigState) => {
  const trimmed: DigState = {
    ...state,
    history: state.history.slice(-HISTORY_KEEP),
    feedback: state.feedback.slice(-FEEDBACK_KEEP),
  };
  need(await redis(["SET", STATE_KEY, JSON.stringify(trimmed)]));
  return trimmed;
};

/** Reads, changes and writes the state in one go. */
export const updateState = async (change: (state: DigState) => DigState | void) => {
  const state = await readState();
  return writeState(change(state) ?? state);
};

export const readLibrary = async (): Promise<string> => {
  const reply = need(await redis(["GET", LIBRARY_KEY]));
  return typeof reply.result === "string" ? reply.result : "";
};

export const writeLibrary = async (text: string) => need(await redis(["SET", LIBRARY_KEY, text]));

export const deleteLibrary = async () => need(await redis(["DEL", LIBRARY_KEY]));

const month = (now = new Date()) => now.toISOString().slice(0, 7);

/** Adds an AI call's cost to this month's /dig total (a new month starts from zero). */
export const withSpend = (state: DigState, dollars: number, calls = 1): DigState => {
  const m = month();
  const spend = state.spend.month === m ? state.spend : { month: m, total: 0, calls: 0 };
  return { ...state, spend: { month: m, total: spend.total + dollars, calls: spend.calls + calls } };
};
