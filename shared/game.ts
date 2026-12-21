export type Fighter = {
  name: string;
  hp: number;
  attack: number;
  armor: number;
  speed: number;
};

export type EquipmentId = "trail" | "heavy" | "light";

export function applyEquipment(fighter: Fighter, equipment: EquipmentId = "trail"): Fighter {
  if (equipment === "heavy") return { ...fighter, armor: fighter.armor + 1, speed: Math.max(0, fighter.speed - 1) };
  if (equipment === "light") return { ...fighter, armor: Math.max(0, fighter.armor - 1), speed: fighter.speed + 1 };
  return fighter;
}

export type Hero = Fighter & { id: string; description: string; mark: string };
export type Story = { title: string; hook: string; prologue: string[] };
export type Encounter = {
  id: string;
  name: string;
  description: string;
  difficulty: string;
  mark: string;
  opponent: Fighter;
  victory: string;
  defeat: string;
};

export type Mode = "dungeon" | "bot";
export type World = { story: Story; heroes: Hero[]; dungeon: Encounter[]; bot: Encounter[] };
export type Side = "left" | "right";
export type FightMove = "none" | "aim" | "brace" | "brew" | "gambit" | "flee";
export type Step = {
  round: number;
  text: string;
  hp: [number, number];
  roll?: number;
};
export type Fight = {
  left: Fighter;
  right: Fighter;
  winner: Side | "draw" | "flee";
  hp: [number, number];
  rounds: number;
  steps: Step[];
  summary: string;
  aftermath?: string;
};

export type Catalog = World & { telegramUrl?: string };
export type PracticeRequest = { heroId: string; mode: Mode; encounterId: string; equipment?: "trail" | "heavy" | "light" };
export type PracticeAction = FightMove;
export type PracticeSessionRequest = PracticeRequest & { interactive?: boolean };
export type PracticeActRequest = { sessionId: string; action: PracticeAction };
export type PracticeResolveRequest = { sessionId: string };
export type PracticeRound = {
  sessionId: string;
  round: number;
  maxRounds: number;
  done: boolean;
  left: Fighter;
  right: Fighter;
  hp: [number, number];
  steps: Step[];
  summary?: string;
  aftermath?: string;
  winner?: Fight["winner"];
  deadline?: number;
  committed?: PracticeAction;
  canFlee?: boolean;
  usedTricks?: string[];
};
