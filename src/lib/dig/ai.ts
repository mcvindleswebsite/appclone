import Anthropic from "@anthropic-ai/sdk";

import { costOf, ME_MODEL, QUICK_MODEL } from "@/lib/me/claude";

/**
 * /dig runs on Claude Opus 5.5 by default: niche recommendations live or die on how many small
 * scenes the model actually knows, and the bigger model knows more of them. "Quick" runs on
 * Claude Sonnet 5.5 at about half the price. Both have server-side fallback, so a policy decline
 * re-runs on another model instead of failing. No temperature: current models reject it.
 */
export const DIG_MODEL = ME_MODEL;
export const DIG_QUICK_MODEL = QUICK_MODEL;
type Model = typeof DIG_MODEL | typeof DIG_QUICK_MODEL;

/** Web search is billed per search on top of tokens: $10 per 1,000. */
const SEARCH_DOLLARS = 0.01;
/** Turns of the submit loop: search, maybe a paused search, then the submission. */
const MAX_TURNS = 4;

let cached: Anthropic | null = null;
const client = () => (cached ??= new Anthropic());

export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY;

export class Declined extends Error {}

const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

const priced = (response: Anthropic.Beta.BetaMessage, model: Model) => {
  // Priced by the model that actually answered (a fallback can switch it).
  const tokens = costOf(response.model || model, response.usage);
  const searches = response.usage.server_tool_use?.web_search_requests ?? 0;
  return { cost: tokens + searches * SEARCH_DOLLARS, searches };
};

/** One call with a JSON-schema response (the taste read). */
export const askJson = async <T>(opts: {
  system: string;
  content: string;
  schema: Record<string, unknown>;
  effort: "low" | "medium" | "high";
  model?: Model;
}): Promise<{ data: T; cost: number }> => {
  const model = opts.model ?? DIG_MODEL;
  const response = await client().beta.messages.create({
    model,
    // The SDK refuses non-streaming calls that could run past 10 minutes (about 21K tokens).
    max_tokens: 20000,
    ...FALLBACK,
    output_config: { effort: opts.effort, format: { type: "json_schema", schema: opts.schema } },
    system: opts.system,
    messages: [{ role: "user", content: opts.content }],
  });
  const { cost } = priced(response, model);
  if (response.stop_reason === "refusal") throw Object.assign(new Declined("Declined"), { cost });
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return { data: JSON.parse(text) as T, cost };
};

/**
 * A tool-terminated loop: the model may search the web (when `searches` > 0), then calls
 * `tool` with its answer. `stable` is the long, rarely changing part of the system prompt and
 * is cached for an hour; `volatile` follows the cache point. Returns the tool input (null if
 * the model never submitted), what every turn cost, and how many searches ran.
 */
export const runSubmit = async <T>(opts: {
  stable: string;
  volatile: string;
  prompt: string;
  tool: Anthropic.Beta.BetaTool;
  effort: "low" | "medium" | "high";
  searches: number;
  model?: Model;
}): Promise<{ data: T | null; cost: number; searches: number }> => {
  const model = opts.model ?? DIG_MODEL;
  const tools: Anthropic.Beta.BetaToolUnion[] = [opts.tool];
  if (opts.searches > 0) {
    // The dynamic-filtering search: Claude trims results in code before they reach its context.
    tools.unshift({ type: "web_search_20260209", name: "web_search", max_uses: opts.searches });
  }
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: opts.stable, cache_control: { type: "ephemeral", ttl: "1h" } },
    { type: "text", text: opts.volatile },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  let cost = 0;
  let searches = 0;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await client().beta.messages.create({
      model,
      max_tokens: 16000,
      ...FALLBACK,
      output_config: { effort: opts.effort },
      system,
      tools,
      messages,
    });
    const spent = priced(response, model);
    cost += spent.cost;
    searches += spent.searches;
    if (response.stop_reason === "refusal") throw Object.assign(new Declined("Declined"), { cost });

    const call = response.content.find(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === opts.tool.name
    );
    if (call) return { data: call.input as T, cost, searches };

    messages.push({ role: "assistant", content: response.content });
    // A paused server-tool turn resumes as-is; otherwise ask for the submission.
    if (response.stop_reason !== "pause_turn") {
      messages.push({ role: "user", content: `Call ${opts.tool.name} with your final answer now.` });
    }
  }
  return { data: null, cost, searches };
};

/** Maps SDK failures to a JSON error response. */
export const aiError = (error: unknown) => {
  if (error instanceof Declined) return Response.json({ error: "The AI declined that one — try a different vibe" }, { status: 422 });
  if (error instanceof Anthropic.RateLimitError) return Response.json({ error: "Rate limited — try again in a minute" }, { status: 429 });
  if (error instanceof Anthropic.APIError) return Response.json({ error: `AI error ${error.status ?? ""}`.trim() }, { status: 502 });
  return null;
};
