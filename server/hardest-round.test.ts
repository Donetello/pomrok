import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import type { Fight, Mode } from "../shared/game.ts";
import { createApi } from "./api.ts";
import { fight, MarbleBox } from "./combat.ts";
import { hardestRound } from "./hardest-round.ts";
import { TomlStore, type State } from "./store.ts";
import { fightPages, handleGameInput, resultMessage } from "./telegram-game.ts";
import { loadWorld } from "./world.ts";

const world = await loadWorld("config/world.toml");
const now = 1_000;
const orysia = { user: { id: 1, first_name: "Орися" }, chatId: 1 };

/** A world in which the outcome of the first hero's fight does not depend on the draws. */
function testWorld(outcome: "defeat" | "draw" | "victory", mode: Mode = "bot") {
  const copy = structuredClone(world);
  const opponent = copy[mode][0].opponent;
  if (outcome === "defeat") Object.assign(opponent, { hp: 100_000, attack: 1000, armor: 1000, speed: 9 });
  else {
    copy.heroes[0].hp = 100_000;
    Object.assign(opponent, outcome === "draw"
      ? { hp: 100_000, attack: 1, armor: 1000, speed: 9 }
      : { hp: 60, attack: 1, armor: 0, speed: 9 });
  }
  return copy;
}

const emptyState = (): State => ({ lastUpdateId: -1, players: [], challenges: [], outbox: [] });

function play(game: typeof world, callback: string, state = emptyState()) {
  handleGameInput(state, game, { ...orysia, callback }, now);
  const message = state.outbox.at(-1);
  assert.ok(message);
  return { state, message };
}

async function temporaryStore(onTestFinished: (cleanup: () => Promise<void>) => void) {
  const dir = await mkdtemp(join(tmpdir(), "pomrok-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return { dir, store: new TomlStore(dir) };
}

/** A defeat record from the hero's health in each entry, given as [round, health]. */
function fightRecord(entries: [number, number][], rounds = entries.at(-1)?.[0] ?? 0): Fight {
  const fighter = world.heroes[0];
  return {
    left: fighter, right: fighter, winner: "right", hp: [0, 1], rounds,
    steps: entries.map(([round, health]) => ({ round, text: "Хід.", hp: [health, 1] })),
    summary: "Перемога — Бот.", aftermath: "Кінець.",
  };
}

/** Rounds 1-5 lose 9, 8, 0, 11 and 7 health. */
const worstInRoundFour: [number, number][] = [[0, 35], [1, 26], [2, 18], [3, 18], [4, 7], [5, 0]];

const insufficient: [string, Fight][] = [
  ["no entries", fightRecord([], 2)],
  ["no round 0 entry", fightRecord([[1, 9], [2, 0]])],
  ["round 2 of 4 missing", fightRecord([[0, 9], [1, 8], [3, 4], [4, 0]])],
  ["negative health", fightRecord([[0, 9], [1, -1], [1, 0]])],
  ["fractional health", fightRecord([[0, 9], [1, 1.5], [1, 0]])],
  ["health that is not a number", fightRecord([[0, 9], [1, Number.NaN], [1, 0]])],
];

test("the largest loss is found outside the last round", () => {
  // Round 4 takes the hero from 18 to 7, more than any other round.
  assert.deepEqual(hardestRound(fightRecord(worstInRoundFour)), { round: 4, start: 18, end: 7 });
});

test("the loss of round 1 is counted from the round 0 health", () => {
  // The first entry of round 1 already shows 26, and round 1 still lost 9 from 35.
  assert.deepEqual(hardestRound(fightRecord([[0, 35], [1, 26], [1, 26], [2, 20]])), { round: 1, start: 35, end: 26 });
});

test("every loss within one round counts towards it", () => {
  // Bleeding and a blow in round 2 add up to 7, which beats the 5 of round 1.
  assert.deepEqual(hardestRound(fightRecord([[0, 30], [1, 25], [2, 23], [2, 18]])), { round: 2, start: 25, end: 18 });
});

test("a tie for the largest loss goes to the earliest round", () => {
  // Rounds 2 and 4 both lose 10, so round 2 is named.
  assert.deepEqual(hardestRound(fightRecord([[0, 30], [1, 28], [2, 18], [3, 17], [4, 7]])), { round: 2, start: 28, end: 18 });
});

test("a fight of one round names round 1", () => {
  // The only round starts at the round 0 health and ends at 0.
  assert.deepEqual(hardestRound(fightRecord([[0, 35], [1, 0]])), { round: 1, start: 35, end: 0 });
});

test("a fight without any health loss has no hardest round", () => {
  // Equal health in every entry means no round lost anything.
  assert.equal(hardestRound(fightRecord([[0, 35], [1, 35], [2, 35]])), undefined);
});

test("insufficient round data gives no hardest round", () => {
  for (const [name, record] of insufficient) {
    // Missing or damaged data is answered with no result, without an error.
    assert.equal(hardestRound(record), undefined, name);
  }
});

const plainResult = "Перемога — Бот.\n\nКінець.";

test("a bot defeat adds the hardest round between the summary and the closing text", () => {
  // The line follows the summary directly; the closing text stays after one blank line.
  assert.equal(resultMessage(fightRecord(worstInRoundFour), "bot"), "Перемога — Бот.\nРаунд 4: 18 → 7 ОЗ\n\nКінець.");
});

test("a bot defeat without a known hardest round keeps today's message", () => {
  const noLoss: [string, Fight] = ["no health lost", fightRecord([[0, 35], [1, 35]])];
  for (const [name, record] of [noLoss, ...insufficient]) {
    // No line and no empty line in its place.
    assert.equal(resultMessage(record, "bot"), plainResult, name);
  }
});

test("a bot victory or draw keeps today's message", () => {
  for (const winner of ["left", "draw"] as const) {
    // The hero lost health, but only a defeat gets the line.
    assert.equal(resultMessage({ ...fightRecord(worstInRoundFour), winner }, "bot"), plainResult, winner);
  }
});

test("story and PvP defeats keep today's message", () => {
  const record = fightRecord(worstInRoundFour);
  // A story fight shows the summary and the closing text only.
  assert.equal(resultMessage(record, "dungeon"), plainResult);
  // A PvP result has no closing text, so it is the summary alone.
  assert.equal(resultMessage({ ...record, aftermath: undefined }, "pvp"), "Перемога — Бот.");
});

test("Telegram sends one message with the hardest round after a bot defeat", () => {
  const game = testWorld("defeat");
  const { state, message } = play(game, `bot:${game.bot[0].id}`);
  const log = state.players[0].lastFight;
  assert.ok(log);
  const rounds = log.summary.match(/Раундів — (\d+)\./)?.[1];
  // Exactly one message is queued.
  assert.equal(state.outbox.length, 1);
  // The only health loss is the final blow, in the last round.
  assert.equal(message.text, `${log.summary}\nРаунд ${rounds}: ${game.heroes[0].hp} → 0 ОЗ\n\n${game.bot[0].defeat}`);
  // The buttons and their order are as before.
  assert.deepEqual(message.keyboard, [
    [{ text: "Ходи бою", callback_data: `log:${log.id}:0` }],
    [{ text: "Лісові пригоди", callback_data: "menu:dungeon" }, { text: "Двобої", callback_data: "menu:arena" }],
    [{ text: "Обрати героя", callback_data: "menu:hero" }, { text: "Мій літопис", callback_data: "menu:profile" }],
    [{ text: "Куди подівся світанок", callback_data: "menu:story" }],
  ]);
});

test("Telegram sends no hardest round after a bot victory, a draw or a story defeat", () => {
  const cases = [
    { outcome: "victory", mode: "bot", closing: world.bot[0].victory },
    { outcome: "draw", mode: "bot", closing: "Обидва ще стоять. Літописець оголосив нічию й сів." },
    { outcome: "defeat", mode: "dungeon", closing: world.dungeon[0].defeat },
  ] as const;
  for (const { outcome, mode, closing } of cases) {
    const game = testWorld(outcome, mode);
    const { state, message } = play(game, `${mode}:${game[mode][0].id}`);
    // The message is the stored summary and the closing text.
    assert.equal(message.text, `${state.players[0].lastFight?.summary}\n\n${closing}`, `${mode} ${outcome}`);
  }
});

test("Telegram sends no hardest round to either PvP player", () => {
  const game = structuredClone(world);
  for (const hero of game.heroes) hero.attack = 1000;
  const state = emptyState();
  const alice = { user: { id: 1, first_name: "Alice", username: "alice" }, chatId: 1 };
  const bob = { user: { id: 2, first_name: "Bob", username: "bob" }, chatId: 2 };
  handleGameInput(state, game, { ...alice, command: "/start" }, now);
  handleGameInput(state, game, { ...bob, command: "/start" }, now);
  handleGameInput(state, game, { ...alice, command: "/challenge @bob" }, now);
  const accept = state.outbox.find((message) => message.chatId === bob.chatId && message.keyboard[0][0].callback_data.startsWith("accept:"));
  assert.ok(accept);
  state.outbox = [];
  handleGameInput(state, game, { ...bob, callback: accept.keyboard[0][0].callback_data }, now);
  const summary = state.players[0].lastFight?.summary;
  // Winner and loser both get the summary alone.
  assert.deepEqual(state.outbox.map(({ chatId, text }) => ({ chatId, text })), [
    { chatId: alice.chatId, text: summary },
    { chatId: bob.chatId, text: summary },
  ]);
});

test("the fight log keeps its pages and page breaks", () => {
  const [a, b, c] = ["a", "b", "c"].map((letter) => letter.repeat(1000));
  const fighter = world.heroes[0];
  const record: Fight = {
    left: fighter, right: fighter, winner: "right", hp: [0, 1], rounds: 1, summary: "",
    steps: [{ round: 0, text: a, hp: [2, 1] }, { round: 1, text: b, hp: [1, 1] }, { round: 1, text: c, hp: [0, 1] }],
  };
  // The third entry no longer fits in 3000 characters, so it opens a second page under its round heading.
  assert.deepEqual(fightPages(record), [`Перший хід\n${a}\n\nРаунд 1\n${b}`, `Раунд 1\n${c}`]);
});

test("the log button after a bot defeat shows the stored page without the health line", () => {
  const game = testWorld("defeat");
  const { state, message } = play(game, `bot:${game.bot[0].id}`);
  const log = state.players[0].lastFight;
  assert.ok(log);
  const reply = play(game, message.keyboard[0][0].callback_data, state);
  // The log message is the page counter followed by the stored page.
  assert.equal(reply.message.text, `Літопис бою · 1/${log.pages.length}\n\n${log.pages[0]}`);
  // No stored page carries the arrow of the hardest-round line.
  assert.ok(log.pages.every((page) => !page.includes("→")));
});

test("the profile shows only the fight summary after a bot defeat", () => {
  const game = testWorld("defeat");
  const { state } = play(game, `bot:${game.bot[0].id}`);
  handleGameInput(state, game, { ...orysia, command: "/profile" }, now);
  const text = state.outbox.at(-1)?.text ?? "";
  // The profile keeps today's format and ends with the stored summary.
  assert.equal(text, `Орися · ${game.heroes[0].name}\nПеремоги — 0 · Поразки — 1 · Нічиї — 0\n\nОстанній бій\n${state.players[0].lastFight?.summary}`);
  // No hardest-round line in the profile.
  assert.ok(!text.includes("→"));
});

test("web practice keeps its response fields and texts after a bot defeat", async ({ onTestFinished }) => {
  const game = testWorld("defeat");
  const api = createApi(game);
  onTestFinished(() => api.close());
  const response = await api.inject({
    method: "POST", url: "/practice",
    payload: { heroId: game.heroes[0].id, mode: "bot", encounterId: game.bot[0].id },
  });
  const result: Fight = response.json();
  // The response has exactly today's fields.
  assert.deepEqual(Object.keys(result).sort(), ["aftermath", "hp", "left", "right", "rounds", "steps", "summary", "winner"]);
  // The closing text is the encounter's own.
  assert.equal(result.aftermath, game.bot[0].defeat);
  // The summary is a single line in today's format.
  assert.equal(result.summary, `Перемога — ${result.right.name}. Раундів — ${result.rounds}. ${result.left.name} ${result.hp[0]}/${result.left.hp} ОЗ · ${result.right.name} ${result.hp[1]}/${result.right.hp} ОЗ.`);
});

test("the combat module returns the same record for the same draws", () => {
  const faces = [4, 4, 4, 1];
  const box = new MarbleBox();
  box.draw = () => faces.shift() ?? 4;
  const result = fight(
    { name: "Щитник", hp: 30, attack: 5, armor: 1, speed: 3 },
    { name: "Олекса", hp: 30, attack: 11, armor: 1, speed: 4 },
    box,
  );
  // The hero loses in the third round.
  assert.equal(result.winner, "right");
  // Final health of the hero and the opponent.
  assert.deepEqual(result.hp, [0, 20]);
  // Three rounds were played.
  assert.equal(result.rounds, 3);
  // Every entry, including the wound and the bleeding, is unchanged.
  assert.deepEqual(result.steps, [
    { round: 0, text: "Олекса починає бій.", hp: [30, 30], roll: undefined },
    { round: 1, text: "Олекса завдає удару. Ціль — Щитник, шкода — 11.", hp: [19, 30], roll: 4 },
    { round: 1, text: "Щитник завдає удару. Ціль — Олекса, шкода — 5.", hp: [19, 25], roll: 4 },
    { round: 2, text: "Олекса завдає удару. Ціль — Щитник, шкода — 11.", hp: [8, 25], roll: 4 },
    { round: 2, text: "Щитник стікає кров’ю після поранення.", hp: [8, 25], roll: 1 },
    { round: 2, text: "Щитник втрачає 2 ОЗ через кровотечу.", hp: [6, 25], roll: undefined },
    { round: 2, text: "Щитник завдає удару. Ціль — Олекса, шкода — 5.", hp: [6, 20], roll: 4 },
    { round: 3, text: "Олекса завдає удару. Ціль — Щитник, шкода — 11.", hp: [0, 20], roll: 4 },
  ]);
  // The summary text is unchanged.
  assert.equal(result.summary, "Перемога — Олекса. Раундів — 3. Щитник 0/30 ОЗ · Олекса 20/30 ОЗ.");
});

test("a bot defeat adds no field to the saved state", async ({ onTestFinished }) => {
  const { dir, store } = await temporaryStore(onTestFinished);
  const game = testWorld("defeat");
  const { state } = play(game, `bot:${game.bot[0].id}`);
  await store.save(state);
  const reopened = new TomlStore(dir);
  await reopened.load();
  const saved = reopened.snapshot();
  // The reloaded state equals the saved one.
  assert.deepEqual(saved, state);
  // The player has today's fields only.
  assert.deepEqual(Object.keys(saved.players[0]).sort(),
    ["createdAt", "draws", "heroId", "id", "lastActiveAt", "lastFight", "losses", "name", "username", "wins"]);
  // The stored fight has today's fields only.
  assert.deepEqual(Object.keys(saved.players[0].lastFight ?? {}).sort(), ["id", "language", "pages", "summary"]);
  // The queued message has today's fields only.
  assert.deepEqual(Object.keys(saved.outbox[0]).sort(), ["chatId", "keyboard", "queuedAt", "text"]);
});

test("a state saved by an earlier release loads and answers /profile", async ({ onTestFinished }) => {
  const { dir, store } = await temporaryStore(onTestFinished);
  await writeFile(join(dir, "state.toml"), `lastUpdateId = 5
challenges = []
outbox = []

[[players]]
id = 1
name = "Орися"
username = ""
heroId = "vanguard"
wins = 0
losses = 1
draws = 0

[players.lastFight]
id = "old"
language = "uk"
summary = "Старий підсумок."
pages = ["Перший хід"]
`);
  await store.load();
  const state = store.snapshot();
  handleGameInput(state, world, { ...orysia, command: "/profile" }, now);
  // The old fight summary is shown as it was stored.
  assert.ok(state.outbox.at(-1)?.text.endsWith("Останній бій\nСтарий підсумок."));
});
