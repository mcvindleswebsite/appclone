import type { Depth, Tier } from "@/types/dig";

/** Shared by the prompt and the page, so the dial shows exactly the mix the model is asked for. */

export const TIER_LABELS: Record<Tier, string> = {
  next_door: "Next door",
  deep_cut: "Deep cut",
  underground: "Underground",
  left_field: "Left field",
};

export const DEPTH_LABELS: Record<Depth, string> = {
  0: "Surface",
  1: "Deeper",
  2: "Crate digger",
  3: "Unhinged",
};

/** The mix of a 12-pick batch at each depth, in TIERS order (next door, deep cut, underground, left field). */
export const DEPTH_MIX: Record<Depth, [number, number, number, number]> = {
  0: [6, 3, 2, 1],
  1: [3, 2, 4, 3],
  2: [1, 2, 5, 4],
  3: [0, 1, 4, 7],
};

export const BATCH_SIZE = 12;
