import type { Fighter } from "../shared/game.ts";

export type Reward = { gold: number; streak: number };

const STREAK_CAP = Number(process.env.REWARD_STREAK_CAP ?? 5);

/** Gold for a won fight: a base from the winner's attack plus a bonus for a quick win on a streak. */
export function rewardFor(winner: Fighter, rounds: number, streak: number): Reward {
  const base = winner.attack * 2;
  const bonus = Math.floor((base * Math.min(streak, STREAK_CAP)) / rounds);
  return { gold: base + bonus, streak: streak + 1 };
}

/** Streak after a fight: grows on a win, resets on a loss. */
export function nextStreak(streak: number, won: boolean): number {
  return won ? streak + 1 : 0;
}
