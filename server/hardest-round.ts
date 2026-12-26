import type { Fight } from "../shared/game.ts";

/**
 * The round in which the hero (the left side) lost the most health; the earliest one on a tie.
 * Returns nothing when no health was lost or the round data is incomplete.
 */
export function hardestRound({ rounds, steps }: Pick<Fight, "rounds" | "steps">) {
  const lastHealth = new Map<number, number>();
  for (const { round, hp: [health] } of steps) {
    if (!Number.isInteger(health) || health < 0) return;
    lastHealth.set(round, health);
  }

  let start = lastHealth.get(0);
  if (start === undefined) return;
  let worst: { round: number; start: number; end: number } | undefined;
  let largestLoss = 0;
  for (let round = 1; round <= rounds; round++) {
    const end = lastHealth.get(round);
    if (end === undefined) return;
    if (start - end > largestLoss) {
      largestLoss = start - end;
      worst = { round, start, end };
    }
    start = end;
  }
  return worst;
}
