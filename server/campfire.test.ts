import assert from "node:assert/strict";
import { test } from "vitest";
import { restAtCampfire } from "./campfire.ts";

test("resting at a campfire restores health for gold", () => {
  const { traveller, healed, paid } = restAtCampfire({ hp: 10, maxHp: 40, gold: 20 });
  assert.equal(healed, 16);
  assert.equal(paid, 5);
  assert.deepEqual(traveller, { hp: 26, maxHp: 40, gold: 15 });
});
