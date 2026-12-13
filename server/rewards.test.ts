import assert from "node:assert/strict";
import { test } from "vitest";
import { nextStreak, rewardFor } from "./rewards.ts";

const hero = { name: "Щитник", hp: 43, attack: 9, armor: 3, speed: 2 };

test("a quick win on a streak pays a bonus", () => {
  assert.deepEqual(rewardFor(hero, 3, 2), { gold: 30, streak: 3 });
});

test("a loss resets the streak", () => {
  assert.equal(nextStreak(4, false), 0);
  assert.equal(nextStreak(4, true), 5);
});
