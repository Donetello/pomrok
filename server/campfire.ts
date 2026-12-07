/** Resting at a campfire between encounters: pay gold, recover health. */
export type Traveller = { hp: number; maxHp: number; gold: number };

export type RestResult = { traveller: Traveller; healed: number; paid: number };

/** Gold for one rest. */
export const REST_PRICE = 5;
/** Share of max health one rest restores. */
export const REST_HEAL_RATIO = 0.4;

export class RestError extends Error {}

export function restAtCampfire(traveller: Traveller, nights = 1): RestResult {
  if (traveller.hp <= 0) throw new RestError("A fallen hero cannot rest.");
  if (nights < 1) throw new RestError("Rest for at least one night.");

  const missing = traveller.maxHp - traveller.hp;
  if (missing === 0) return { traveller, healed: 0, paid: 0 };

  const price = REST_PRICE * nights;
  if (traveller.gold < price) throw new RestError("Not enough gold to rest.");

  const healed = Math.min(missing, Math.round(traveller.maxHp * REST_HEAL_RATIO * nights));
  return {
    traveller: { ...traveller, hp: traveller.hp + healed, gold: traveller.gold - price },
    healed,
    paid: price,
  };
}
