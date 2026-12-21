import { randomInt } from "node:crypto";
import { applyEquipment, type Encounter, type EquipmentId, type Fight, type Fighter, type Step } from "../shared/game.ts";

export const MAX_ROUNDS = 12;
export const MAX_TRICKS = 3;
export const fightTricks = ["none", "aim", "brace", "brew", "gambit"] as const;
export type FightTrick = typeof fightTricks[number];
export type FightMove = FightTrick | "flee";
export type { EquipmentId };
export { applyEquipment };

export class MarbleBox {
  private available: number[] = [];

  constructor(random: (max: number) => number = randomInt) {
    this.random = random;
  }

  private readonly random: (max: number) => number;

  remaining(): number[] {
    return [...this.available];
  }

  restore(faces: number[]) {
    this.available = [...faces];
  }

  draw(): number {
    if (!this.available.length) this.available = [1, 2, 3, 4, 5, 6];
    const [face] = this.available.splice(this.random(this.available.length), 1);
    return face;
  }
}

export type Combatant = Fighter & {
  current: number;
  wounded: boolean;
  bleed: number;
  weakened: number;
  trickLock: number;
  usedTricks: FightTrick[];
};
export type LiveFight = {
  left: Combatant;
  right: Combatant;
  order: [0 | 1, 0 | 1];
  round: number;
  steps: Step[];
  faces: number[];
  fled?: boolean;
};

export function isFightTrick(value: string | undefined): value is FightTrick {
  return fightTricks.includes(value as FightTrick);
}

export function isFightMove(value: string | undefined): value is FightMove {
  return value === "flee" || isFightTrick(value);
}

export function fighterPower(fighter: Pick<Fighter, "hp" | "attack" | "armor" | "speed">) {
  return fighter.hp + fighter.attack * 4 + fighter.armor * 3 + fighter.speed;
}

export function monsterOverwhelms(hero: Fighter, monster: Fighter) {
  return fighterPower(monster) >= fighterPower(hero) * 1.1;
}

export function canUseTrick(actor: Combatant, trick: FightTrick) {
  if (trick === "none") return true;
  const used = actor.usedTricks ?? [];
  return used.length < MAX_TRICKS && !used.includes(trick);
}

function asCombatant(fighter: Fighter): Combatant {
  return { ...fighter, current: fighter.hp, wounded: false, bleed: 0, weakened: 0, trickLock: 0, usedTricks: [] };
}

function health(live: LiveFight): [number, number] {
  return [live.left.current, live.right.current];
}

function alive(live: LiveFight) {
  return !live.fled && live.left.current > 0 && live.right.current > 0;
}

function sides(live: LiveFight): [Combatant, Combatant] {
  return [live.left, live.right];
}

export function startLiveFight(left: Fighter, right: Fighter, box = new MarbleBox()): LiveFight {
  const live: LiveFight = {
    left: asCombatant(left),
    right: asCombatant(right),
    order: [0, 1],
    round: 0,
    steps: [],
    faces: [],
  };
  const initiative = left.speed === right.speed ? box.draw() : undefined;
  const first = initiative !== undefined
    ? (initiative <= 3 ? 0 : 1)
    : (left.speed > right.speed ? 0 : 1);
  live.order = [first, (1 - first) as 0 | 1];
  live.steps.push({
    round: 0,
    text: `${sides(live)[first].name} починає бій.`,
    hp: health(live),
  });
  live.faces = box.remaining();
  return live;
}

function checkWound(live: LiveFight, target: Combatant, box: MarbleBox) {
  if (target.wounded || target.current <= 0 || target.current * 2 > target.hp) return;
  target.wounded = true;
  const roll = box.draw();
  if (roll === 1) {
    target.bleed = 2;
    live.steps.push({ round: live.round, text: `${target.name} стікає кров’ю після поранення.`, hp: health(live) });
  } else if (roll === 2) {
    target.weakened = 2;
    live.steps.push({ round: live.round, text: `${target.name} слабшає від поранення.`, hp: health(live) });
  } else {
    live.steps.push({ round: live.round, text: `${target.name} дістає рану й тримається на ногах.`, hp: health(live) });
  }
}

function applyTrick(live: LiveFight, actor: Combatant, trick: FightTrick, box: MarbleBox) {
  const mods = { attack: 0, armor: 0 };
  actor.usedTricks ??= [];
  if (trick === "none") return mods;
  if (!canUseTrick(actor, trick)) {
    live.steps.push({
      round: live.round,
      text: `${actor.name} уже не може взяти цей трюк і просто б’є.`,
      hp: health(live),
    });
    return mods;
  }
  actor.usedTricks.push(trick);
  if (trick === "aim") {
    live.steps.push({
      round: live.round,
      text: `${actor.name} бере приціл: удар сильніший, зате броня на цей раунд слабша.`,
      hp: health(live),
    });
    return { attack: 3, armor: -2 };
  }
  if (trick === "brace") {
    live.steps.push({
      round: live.round,
      text: `${actor.name} ставить заслін: броня міцніша, зате удар слабший.`,
      hp: health(live),
    });
    return { attack: -3, armor: 3 };
  }
  if (trick === "brew") {
    const healed = Math.min(5, actor.hp - actor.current);
    actor.current += healed;
    live.steps.push({
      round: live.round,
      text: `${actor.name} робить ковток і повертає ${healed} ОЗ. Цей удар слабший.`,
      hp: health(live),
    });
    return { attack: -2, armor: 0 };
  }
  const risk = box.draw();
  if (risk === 1) {
    actor.current = 0;
    live.steps.push({
      round: live.round,
      text: `${actor.name} іде ва-банк і зривається. Бій програно.`,
      hp: health(live),
    });
    return mods;
  }
  if (risk <= 4) {
    const loss = Math.min(8, actor.current);
    actor.current -= loss;
    live.steps.push({
      round: live.round,
      text: `${actor.name} іде ва-банк і сам втрачає ${loss} ОЗ.`,
      hp: health(live),
    });
    return mods;
  }
  live.steps.push({
    round: live.round,
    text: `${actor.name} іде ва-банк: удар цього раунду значно сильніший.`,
    hp: health(live),
  });
  return { attack: 8, armor: 0 };
}

export function npcTrick(actor: Combatant, box: MarbleBox): FightTrick {
  const roll = box.draw();
  const pick = (trick: FightTrick) => canUseTrick(actor, trick) ? trick : "none";
  if (actor.current * 2 <= actor.hp) return pick(roll <= 3 ? "brew" : "brace");
  if (roll <= 3) return "none";
  if (roll === 4) return pick("aim");
  if (roll === 5) return pick("brace");
  return pick("gambit");
}

export function playLiveRound(
  live: LiveFight,
  leftMove: FightMove,
  rightMove: FightMove | undefined,
  box = new MarbleBox(),
) {
  if (!alive(live) || live.round >= MAX_ROUNDS) return live;
  box.restore(live.faces);
  live.round++;
  if (leftMove === "flee" || rightMove === "flee") {
    const heroFlees = leftMove === "flee";
    const runner = heroFlees ? live.left : live.right;
    const foe = heroFlees ? live.right : live.left;
    if (monsterOverwhelms(runner, foe)) {
      live.fled = true;
      live.steps.push({
        round: live.round,
        text: `${runner.name} тікає. Супротивник ${foe.name} надто сильний, тож утеча вдалася.`,
        hp: health(live),
      });
      live.faces = box.remaining();
      return live;
    }
    live.steps.push({
      round: live.round,
      text: `${runner.name} пробує втекти, але ${foe.name} не настільки сильніший. Утеча не вдалася.`,
      hp: health(live),
    });
  }
  const leftTrick = leftMove === "flee" ? "none" : leftMove;
  const resolvedRight = rightMove === undefined ? npcTrick(live.right, box) : rightMove === "flee" ? "none" : rightMove;
  const fighters = sides(live);
  const tricks: [FightTrick, FightTrick] = [leftTrick, resolvedRight];
  const mods = [
    applyTrick(live, live.left, tricks[0], box),
    applyTrick(live, live.right, tricks[1], box),
  ];
  if (!alive(live)) {
    live.faces = box.remaining();
    return live;
  }

  for (const index of live.order) {
    const actor = fighters[index];
    const target = fighters[1 - index];
    if (actor.bleed > 0) {
      actor.bleed--;
      const loss = Math.min(2, actor.current);
      actor.current -= loss;
      live.steps.push({
        round: live.round,
        text: `${actor.name} втрачає ${loss} ОЗ через кровотечу.`,
        hp: health(live),
      });
      if (!alive(live)) break;
    }
    const penalty = actor.weakened > 0 ? 3 : 0;
    actor.weakened = Math.max(0, actor.weakened - 1);
    const roll = box.draw();
    if (roll === 1) {
      live.steps.push({
        round: live.round,
        text: `${actor.name} промахується. Повітря не постраждало.`,
        hp: health(live),
      });
      continue;
    }
    const damage = Math.max(
      1,
      actor.attack + mods[index].attack + roll - 3
        - Math.max(0, target.armor + mods[1 - index].armor)
        - penalty
        + (roll === 6 ? 3 : 0),
    );
    target.current = Math.max(0, target.current - damage);
    live.steps.push({
      round: live.round,
      text: `${actor.name} завдає ${roll === 6 ? "критичного удару" : "удару"}. Ціль — ${target.name}, шкода — ${damage}.`,
      hp: health(live),
    });
    checkWound(live, target, box);
    if (!alive(live)) break;
  }

  live.faces = box.remaining();
  return live;
}

export function liveFightDone(live: LiveFight) {
  return !alive(live) || live.round >= MAX_ROUNDS;
}

export function finishLiveFight(live: LiveFight, left: Fighter, right: Fighter): Fight {
  const hp = health(live);
  const winner = live.fled ? "flee" : hp[0] === 0 ? "right" : hp[1] === 0 ? "left" : "draw";
  const result = winner === "flee" ? "Втеча" : winner === "draw" ? "Нічия" : `Перемога — ${winner === "left" ? left.name : right.name}`;
  const summary = `${result}. Раундів — ${live.round}. ${left.name} ${hp[0]}/${left.hp} ОЗ · ${right.name} ${hp[1]}/${right.hp} ОЗ.`;
  return { left, right, winner, hp, rounds: live.round, steps: live.steps, summary };
}

export function fight(left: Fighter, right: Fighter, box = new MarbleBox()): Fight {
  const live = startLiveFight(left, right, box);
  while (!liveFightDone(live)) playLiveRound(live, "none", "none", box);
  return finishLiveFight(live, left, right);
}

export function fightEncounter(hero: Fighter, encounter: Encounter): Fight {
  const result = fight(hero, encounter.opponent);
  const aftermath = encounterAftermath(result, encounter);
  return { ...result, aftermath };
}

export function encounterAftermath(result: Fight, encounter: Encounter) {
  if (result.winner === "flee") return "Ти вислизнув. Перемоги немає, зате ноги цілі.";
  return result.winner === "draw" ? "Обидва ще стоять. Літописець оголосив нічию й сів." :
    result.winner === "left" ? encounter.victory : encounter.defeat;
}
