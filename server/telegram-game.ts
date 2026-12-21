import { randomUUID } from "node:crypto";
import type { Encounter, Fight, Fighter, Mode, World } from "../shared/game.ts";
import { combatRules, equipmentOptions, fleeButton, MAX_ROUNDS, MAX_TRICKS, ROUND_WINDOW_MS, roundLabel, trickButtons } from "../shared/uk.ts";
import {
  applyEquipment, canUseTrick, encounterAftermath, finishLiveFight, isFightMove,
  monsterOverwhelms, playLiveRound, startLiveFight, type EquipmentId,
} from "./combat.ts";
import { emptyGameTotals } from "./game-totals.ts";
import type { Button, Player, SavedFight, State } from "./store.ts";

export type TelegramUser = { id: number; first_name: string; username?: string };
export type GameInput = { user: TelegramUser; chatId: number; command?: string; callback?: string };

const button = (text: string, callback_data: string): Button => ({ text, callback_data });
const home = button("До корчми", "menu:home");
const menu = [
  [button("Лісові пригоди", "menu:dungeon"), button("Двобої", "menu:arena")],
  [button("Корчма", "menu:hero"), button("Мій літопис", "menu:profile")],
  [button("Куди подівся світанок", "menu:story")],
];
function roundKeyboard(fight: SavedFight, owner: Player) {
  const mine = fight.leftId === owner.id ? fight.live.left : fight.live.right;
  const theirs = fight.leftId === owner.id ? fight.live.right : fight.live.left;
  const tricks = trickButtons
    .filter(({ id }) => canUseTrick(mine, id))
    .map(({ id, label }) => button(label, `act:${id}`));
  const rows = tricks.length ? [tricks.slice(0, 2), tricks.slice(2)].filter((row) => row.length) : [];
  const canFlee = fight.kind === "dungeon" && monsterOverwhelms(mine, theirs);
  if (canFlee) rows.push([button(fleeButton.label, `act:${fleeButton.id}`)]);
  return rows;
}
const label = (player: Player) => player.username ? `@${player.username}` : player.name;
const doublesNote = "Тінь пана Помрока вміє ставити двійників, тож різні гравці можуть вести однакових героїв.";

function fightPages(result: Fight): string[] {
  const pages: string[] = [];
  let page = "";
  let previousRound = -1;
  for (const step of result.steps) {
    const heading = step.round !== previousRound ? `\n${roundLabel(step.round)}\n` : "";
    const line = `${step.text}\n`;
    if (page.length + heading.length + line.length > 3000) {
      pages.push(page.trim());
      page = `${roundLabel(step.round)}\n`;
    } else {
      page += heading;
    }
    page += line;
    previousRound = step.round;
  }
  if (page) pages.push(page.trim());
  return pages;
}

function roundSteps(fight: SavedFight, round: number) {
  return fight.live.steps.filter((step) => step.round === round).map((step) => step.text).join("\n");
}

function migratePlayer(player: Player) {
  if (player.heroChosen === undefined && player.heroId) {
    player.heroChosen = true;
    player.unlockedHeroes ??= [player.heroId];
    player.heroToken ??= 1;
  }
  player.unlockedHeroes ??= player.heroChosen ? [player.heroId] : [];
  player.heroToken ??= player.heroChosen ? 1 : 0;
  player.equipment ??= "trail";
}

export function expireDueFights(state: State, world: World, now = Date.now()) {
  const before = state.outbox.length;
  for (const fight of [...(state.fights ?? [])]) {
    if ((fight.roundDeadline ?? 0) > now) continue;
    const left = state.players.find(({ id }) => id === fight.leftId);
    if (!left) continue;
    handleGameInput(state, world, {
      user: { id: left.id, first_name: left.name, username: left.username || undefined },
      chatId: left.id,
      callback: "act:timeout",
    }, now);
  }
  return state.outbox.length !== before || (state.fights ?? []).some((fight) => (fight.roundDeadline ?? 0) <= now);
}

export function handleGameInput(state: State, world: World, input: GameInput, now = Date.now()) {
  const say = (text: string, keyboard: Button[][] = menu, chatId = input.chatId) =>
    state.outbox.push({ chatId, text, keyboard, queuedAt: now });
  const rawCommand = input.command?.trim().split(/\s+/) ?? [];
  const command = rawCommand[0]?.split("@")[0]?.toLowerCase();
  const [action, value, detail] = input.callback?.split(":") ?? [];
  if (!input.callback && !command?.startsWith("/")) return;

  const totals = state.gameTotals ??= emptyGameTotals();
  const pending = state.challenges.filter((challenge) => challenge.expires > now);
  totals.challenges.expired += state.challenges.length - pending.length;
  state.challenges = pending;
  state.fights ??= [];
  state.queue ??= [];
  let player = state.players.find(({ id }) => id === input.user.id);
  if (!player) {
    player = {
      id: input.user.id, name: input.user.first_name, username: input.user.username ?? "",
      heroId: world.heroes[0].id, wins: 0, losses: 0, draws: 0,
      createdAt: now, heroChosen: false, unlockedHeroes: [], heroToken: 0, equipment: "trail",
    };
    state.players.push(player);
  }
  migratePlayer(player);
  player.name = input.user.first_name;
  player.username = input.user.username ?? "";
  player.lastActiveAt = now;
  const currentPlayer = player;
  const heroFor = (owner: Player) => world.heroes.find(({ id }) => id === owner.heroId) ?? world.heroes[0];
  const fighterName = (owner: Player) => `${heroFor(owner).name} · ${label(owner)}`;
  const combatant = (owner: Player) => applyEquipment({ ...heroFor(owner), name: fighterName(owner) }, owner.equipment);
  const onlineName = (botId: string) =>
    `${botId === "vesper" ? "Легінь" : botId === "ember" ? "Мольфар" : "Щитник"} · мандрівник`;
  const activeFight = () => state.fights!.find((fight) =>
    fight.leftId === currentPlayer.id || fight.rightPlayerId === currentPlayer.id);
  const queued = () => state.queue!.some((entry) => entry.playerId === currentPlayer.id);
  const chosen = () => Boolean(currentPlayer.heroChosen);

  function askHero() {
    say(`Спочатку обери героя в корчмі. Ним користуватимешся далі.\n\n${doublesNote}\n\n${world.heroes.map((entry) => `${entry.name} · ${entry.description}`).join("\n")}`,
      world.heroes.map((entry) => [button(entry.name, `hero:${entry.id}`)]));
  }

  function busyNotice() {
    if (activeFight()) {
      say("Спочатку заверши поточний бій. Раунд закінчиться сам.", roundKeyboard(activeFight()!, currentPlayer));
      return true;
    }
    if (queued()) {
      say("Ти вже шукаєш суперника на майдані.", [[button("Скасувати пошук", "queue:cancel")], [home]]);
      return true;
    }
    return false;
  }

  function promptRound(fight: SavedFight, owner: Player) {
    const mine = fight.leftId === owner.id ? fight.live.left : fight.live.right;
    const theirs = fight.leftId === owner.id ? fight.live.right : fight.live.left;
    const seconds = Math.max(1, Math.ceil(((fight.roundDeadline ?? now) - now) / 1000));
    say(
      `Раунд ${fight.live.round + 1} з ${MAX_ROUNDS}\n${mine.name} ${mine.current}/${mine.hp} ОЗ · ${theirs.name} ${theirs.current}/${theirs.hp} ОЗ\nРаунд закінчиться сам через ${seconds} с. Можна взяти один трюк. За бій лишилося ${Math.max(0, MAX_TRICKS - (mine.usedTricks?.length ?? 0))} з ${MAX_TRICKS}.`,
      roundKeyboard(fight, owner),
      owner.id,
    );
  }

  function finishFight(saved: SavedFight) {
    const leftPlayer = state.players.find(({ id }) => id === saved.leftId);
    const rightPlayer = saved.rightPlayerId ? state.players.find(({ id }) => id === saved.rightPlayerId) : undefined;
    if (!leftPlayer) return;
    const pick = ({ name, hp, attack, armor, speed }: SavedFight["live"]["left"]) =>
      ({ name, hp, attack, armor, speed });
    const result = finishLiveFight(saved.live, pick(saved.live.left), pick(saved.live.right));
    const encounter = saved.encounterMode && saved.encounterId
      ? world[saved.encounterMode].find(({ id }) => id === saved.encounterId)
      : undefined;
    if (encounter && saved.kind !== "online") result.aftermath = encounterAftermath(result, encounter);
    const report = { id: randomUUID(), language: "uk" as const, summary: result.summary, pages: fightPages(result) };
    const participants = rightPlayer ? [leftPlayer, rightPlayer] : [leftPlayer];
    for (const [index, participant] of participants.entries()) {
      const side = index === 0 ? "left" : "right";
      if (result.winner !== "flee") {
        if (result.winner === "draw") participant.draws++;
        else if (result.winner === side) participant.wins++;
        else participant.losses++;
      }
      participant.lastFight = report;
      const text = [
        result.aftermath ? `${report.summary}\n\n${result.aftermath}` : report.summary,
        "Запис збережено в літописі. Відкрий «Мій літопис», щоб переглянути його пізніше.",
      ].join("\n\n");
      say(text, [
        [button("Ходи бою", `log:${report.id}:0`), button("Мій літопис", "menu:profile")],
        ...menu,
      ], participant.id);
    }
    if (saved.kind === "dungeon") totals.fights.dungeon++;
    else if (saved.kind === "online" && saved.rightPlayerId) totals.fights.pvp++;
    else if (saved.kind === "duel" && saved.rightPlayerId) totals.fights.pvp++;
    else totals.fights.bot++;
    state.fights = state.fights!.filter(({ id }) => id !== saved.id);
  }

  function resolveRound(saved: SavedFight) {
    playLiveRound(
      saved.live,
      saved.pendingLeft ?? "none",
      saved.rightPlayerId ? saved.pendingRight ?? "none" : undefined,
    );
    saved.pendingLeft = undefined;
    saved.pendingRight = undefined;
    const leftPlayer = state.players.find(({ id }) => id === saved.leftId);
    const rightPlayer = saved.rightPlayerId ? state.players.find(({ id }) => id === saved.rightPlayerId) : undefined;
    const report = `Раунд ${saved.live.round}\n\n${roundSteps(saved, saved.live.round)}`;
    if (leftPlayer) say(report, [], leftPlayer.id);
    if (rightPlayer) say(report, [], rightPlayer.id);
    if (saved.live.left.current <= 0 || saved.live.right.current <= 0 || saved.live.round >= MAX_ROUNDS) {
      finishFight(saved);
      return;
    }
    saved.roundDeadline = now + ROUND_WINDOW_MS;
    if (leftPlayer) promptRound(saved, leftPlayer);
    if (rightPlayer) promptRound(saved, rightPlayer);
  }

  function beginFight(saved: Omit<SavedFight, "id" | "live"> & { left: Fighter; right: Fighter }) {
    const live = startLiveFight(saved.left, saved.right);
    const fight: SavedFight = {
      id: randomUUID(),
      kind: saved.kind,
      leftId: saved.leftId,
      rightPlayerId: saved.rightPlayerId,
      botId: saved.botId,
      encounterMode: saved.encounterMode,
      encounterId: saved.encounterId,
      live,
      roundDeadline: now + ROUND_WINDOW_MS,
    };
    state.fights!.push(fight);
    const leftPlayer = state.players.find(({ id }) => id === fight.leftId);
    const rightPlayer = fight.rightPlayerId ? state.players.find(({ id }) => id === fight.rightPlayerId) : undefined;
    const opening = live.steps[0]?.text ?? "Бій почався.";
    if (leftPlayer) say(opening, [], leftPlayer.id);
    if (rightPlayer) say(opening, [], rightPlayer.id);
    if (leftPlayer) promptRound(fight, leftPlayer);
    if (rightPlayer) promptRound(fight, rightPlayer);
  }

  function startEncounter(encounter: Encounter, mode: Mode) {
    beginFight({
      kind: mode === "dungeon" ? "dungeon" : "duel",
      leftId: currentPlayer.id,
      botId: mode === "bot" ? encounter.id : undefined,
      encounterMode: mode,
      encounterId: encounter.id,
      left: combatant(currentPlayer),
      right: encounter.opponent,
    });
  }

  function firstFreeBot() {
    const busy = new Set(state.fights!.map((fight) => fight.botId).filter(Boolean));
    return world.bot.find((entry) => !busy.has(entry.id));
  }

  function matchOnline() {
    state.queue = state.queue!.filter((entry) => entry.playerId !== currentPlayer.id);
    const waiting = state.queue!.find((entry) => entry.playerId !== currentPlayer.id);
    if (waiting) {
      const opponent = state.players.find(({ id }) => id === waiting.playerId);
      state.queue = state.queue!.filter((entry) => entry.playerId !== waiting.playerId);
      if (opponent) {
        beginFight({
          kind: "online",
          leftId: opponent.id,
          rightPlayerId: currentPlayer.id,
          left: combatant(opponent),
          right: combatant(currentPlayer),
        });
        return;
      }
    }
    const bot = firstFreeBot();
    if (bot) {
      beginFight({
        kind: "online",
        leftId: currentPlayer.id,
        botId: bot.id,
        encounterMode: "bot",
        encounterId: bot.id,
        left: combatant(currentPlayer),
        right: { ...bot.opponent, name: onlineName(bot.id) },
      });
      return;
    }
    state.queue!.push({ playerId: currentPlayer.id, since: now });
    say("Шукаємо суперника на майдані.", [[button("Скасувати пошук", "queue:cancel")], [home]]);
  }

  function encounters(mode: Mode) {
    const title = mode === "dungeon" ? "Куди підеш шукати світанок?" : "Кого кличеш на двобій?";
    say(title, [
      ...world[mode].map((entry) => [button(`${entry.name} · ${entry.difficulty}`, `scene:${mode}:${entry.id}`)]),
      [home],
    ]);
  }

  function tavern() {
    const hero = heroFor(currentPlayer);
    const gear = equipmentOptions.find(({ id }) => id === currentPlayer.equipment) ?? equipmentOptions[0];
    const unlocked = currentPlayer.unlockedHeroes ?? [];
    const token = currentPlayer.heroToken ?? 0;
    say([
      `Корчма\n${fighterName(currentPlayer)}`,
      hero.description,
      `Оснащення: ${gear.label}. ${gear.note}`,
      token ? "Є один безкоштовний жетон на ще одного героя." : "Іншого героя пізніше можна буде взяти за внутрішню валюту.",
      doublesNote,
    ].join("\n\n"), [
      ...world.heroes.map((entry) => [button(
        unlocked.includes(entry.id) ? `Вести ${entry.name}` : token ? `Відкрити ${entry.name}` : entry.name,
        unlocked.includes(entry.id) || token ? `hero:${entry.id}` : "hero:locked",
      )]),
      equipmentOptions.map(({ id, label }) => button(label, `gear:${id}`)),
      [home],
    ]);
  }

  if (action === "log") {
    const log = currentPlayer.lastFight;
    const index = Number(detail);
    if (log?.language !== "uk" || log.id !== value || !Number.isInteger(index) || !log.pages[index]) {
      say("Цей запис недоступний. Останній бій шукай у своєму літописі.");
      return;
    }
    const navigation: Button[] = [];
    if (index > 0) navigation.push(button("Назад", `log:${log.id}:${index - 1}`));
    if (index + 1 < log.pages.length) navigation.push(button("Далі", `log:${log.id}:${index + 1}`));
    say(`Літопис бою · ${index + 1}/${log.pages.length}\n\n${log.pages[index]}`, navigation.length ? [navigation, [home]] : [[home]]);
    return;
  }

  if (action === "act") {
    const fight = activeFight();
    if (!fight) {
      say("Зараз немає раунду, на який можна відповісти.");
      return;
    }
    if (value === "timeout") {
      if ((fight.roundDeadline ?? 0) > now) return;
      if (!fight.pendingLeft) fight.pendingLeft = "none";
      if (fight.rightPlayerId && !fight.pendingRight) fight.pendingRight = "none";
      resolveRound(fight);
      return;
    }
    if ((fight.roundDeadline ?? 0) <= now) {
      if (!fight.pendingLeft) fight.pendingLeft = "none";
      if (fight.rightPlayerId && !fight.pendingRight) fight.pendingRight = "none";
      resolveRound(fight);
      say("Раунд уже закінчився сам.");
      return;
    }
    if (!isFightMove(value) || value === "none") {
      say("Зараз немає раунду, на який можна відповісти.");
      return;
    }
    const side = fight.leftId === currentPlayer.id ? "left" : "right";
    if ((side === "left" && fight.pendingLeft) || (side === "right" && fight.pendingRight)) {
      say("У цьому раунді вже обрано одну дію. Раунд закінчиться сам.");
      return;
    }
    const mine = side === "left" ? fight.live.left : fight.live.right;
    const theirs = side === "left" ? fight.live.right : fight.live.left;
    if (value === "flee") {
      if (fight.kind !== "dungeon" || !monsterOverwhelms(mine, theirs)) {
        say("Утеча тут не допоможе.");
        return;
      }
    } else if (!canUseTrick(mine, value)) {
      say("Цей трюк у цьому бою вже недоступний.");
      return;
    }
    if (side === "left") fight.pendingLeft = value;
    else fight.pendingRight = value;
    say(value === "flee" ? "Спробу втечі прийнято. Раунд закінчиться сам." : "Трюк прийнято. Раунд закінчиться сам.");
    return;
  }

  if (action === "queue" && value === "cancel") {
    state.queue = state.queue!.filter((entry) => entry.playerId !== currentPlayer.id);
    say("Пошук скасовано.");
    return;
  }

  if (action === "accept" || action === "decline") {
    const challenge = state.challenges.find(({ id, to }) => id === value && to === currentPlayer.id);
    const challenger = state.players.find(({ id }) => id === challenge?.from);
    if (!challenge || !challenger) {
      say("Цей виклик уже недійсний.");
      return;
    }
    if (!chosen()) {
      askHero();
      return;
    }
    if (activeFight() || state.fights!.some((fight) => fight.leftId === challenger.id || fight.rightPlayerId === challenger.id)) {
      say("Зараз не можна прийняти виклик: хтось із вас уже в бою.");
      return;
    }
    state.challenges = state.challenges.filter(({ id }) => id !== challenge.id);
    if (action === "decline") {
      totals.challenges.declined++;
      say("Виклик відхилено.");
      say(`${label(currentPlayer)} відхиляє твій виклик.`, menu, challenger.id);
    } else {
      totals.challenges.accepted++;
      beginFight({
        kind: "duel",
        leftId: challenger.id,
        rightPlayerId: currentPlayer.id,
        left: combatant(challenger),
        right: combatant(currentPlayer),
      });
    }
    return;
  }

  if (action === "scene" && (value === "dungeon" || value === "bot")) {
    const encounter = world[value].find(({ id }) => id === detail);
    if (!encounter) say("Ця пригода вже недоступна.");
    else say(`${encounter.name}\n\n${encounter.description}\n\nСуперник — ${encounter.opponent.name}`, [
      [button(value === "bot" ? "Викликати на двобій" : "До бою", `${value}:${encounter.id}`)],
      [button("Інша зустріч", value === "dungeon" ? "menu:dungeon" : "menu:bots"), home],
    ]);
    return;
  }

  if (action === "dungeon" || action === "bot") {
    if (!chosen()) {
      askHero();
      return;
    }
    if (busyNotice()) return;
    const encounter = world[action].find(({ id }) => id === value);
    if (!encounter) say("Ця пригода вже недоступна.");
    else startEncounter(encounter, action);
    return;
  }

  if (action === "hero") {
    const hero = world.heroes.find(({ id }) => id === value);
    if (!hero) {
      say(value === "locked" ? "Цей герой ще закритий. Пізніше його можна буде взяти за внутрішню валюту." : "Цей герой недоступний.");
      return;
    }
    if (activeFight()) {
      say("Під час бою героя не змінюють.");
      return;
    }
    const unlocked = currentPlayer.unlockedHeroes ?? [];
    if (!currentPlayer.heroChosen) {
      currentPlayer.heroChosen = true;
      currentPlayer.heroId = hero.id;
      currentPlayer.unlockedHeroes = [hero.id];
      currentPlayer.heroToken = 1;
      say(`Твій герой — ${fighterName(currentPlayer)}. Ім’я й опис героя не змінюються. Є один безкоштовний жетон на ще одного героя.`);
      return;
    }
    if (unlocked.includes(hero.id)) {
      currentPlayer.heroId = hero.id;
      say(`Тепер ти ведеш ${fighterName(currentPlayer)}.`);
      return;
    }
    if ((currentPlayer.heroToken ?? 0) > 0) {
      currentPlayer.heroToken = (currentPlayer.heroToken ?? 1) - 1;
      currentPlayer.unlockedHeroes = [...unlocked, hero.id];
      currentPlayer.heroId = hero.id;
      say(`Жетон витрачено. Тепер ти ведеш ${fighterName(currentPlayer)}. Далі користуєшся лише одним героєм.`);
      return;
    }
    say("Цей герой ще закритий. Пізніше його можна буде взяти за внутрішню валюту.");
    return;
  }

  if (action === "gear") {
    if (!chosen()) {
      askHero();
      return;
    }
    if (activeFight()) {
      say("Під час бою оснащення не змінюють.");
      return;
    }
    const gear = equipmentOptions.find(({ id }) => id === value);
    if (!gear) {
      say("Такого оснащення немає.");
      return;
    }
    currentPlayer.equipment = gear.id as EquipmentId;
    say(`Оснащення: ${gear.label}. ${gear.note}`);
    return;
  }

  if (command === "/challenge") {
    if (!chosen()) {
      askHero();
      return;
    }
    if (busyNotice()) return;
    const username = rawCommand[1]?.toLowerCase();
    if (!username || !/^@[a-z0-9_]{1,32}$/.test(username)) {
      say("Напиши /challenge @username. Суперник має спершу відкрити «Помрок».");
      return;
    }
    const target = state.players.find((candidate) => candidate.username.toLowerCase() === username.slice(1));
    if (!target || target.id === currentPlayer.id) {
      say("Обери іншого гравця, який уже відкрив гру й має ім’я користувача в Telegram.");
      return;
    }
    const id = randomUUID();
    const exists = state.challenges.some((entry) =>
      (entry.from === currentPlayer.id && entry.to === target.id)
      || (entry.from === target.id && entry.to === currentPlayer.id));
    if (exists || state.challenges.filter((entry) => entry.from === currentPlayer.id).length >= 3) {
      say(exists ? "Ви вже маєте незавершений виклик." : "Зачекай відповіді на один із трьох своїх викликів.");
      return;
    }
    state.challenges.push({ id, from: currentPlayer.id, to: target.id, expires: now + 86_400_000 });
    totals.challenges.created++;
    say(`${label(currentPlayer)} кличе тебе на двобій. Маєш 24 години на відповідь.`,
      [[button("Прийняти", `accept:${id}`), button("Відхилити", `decline:${id}`)]], target.id);
    say(`Виклик для ${label(target)} надіслано.`);
    return;
  }

  const screen = action === "menu" ? value : command?.slice(1);
  if (!chosen() && screen && !["hero", "story", "help", "start", "home"].includes(screen)) {
    askHero();
    return;
  }
  if (screen && !["profile", "help", "story", "hero"].includes(screen) && (activeFight() || queued())) {
    busyNotice();
    return;
  }

  switch (screen) {
    case "dungeon":
      encounters("dungeon");
      return;
    case "bots":
      encounters("bot");
      return;
    case "arena":
      say("На майдані можна знайти суперника або викликати когось на двобій.", [
        [button("Знайти суперника", "menu:online")],
        [button("Викликати на двобій", "menu:bots")],
        [home],
      ]);
      return;
    case "online":
      if (busyNotice()) return;
      matchOnline();
      return;
    case "hero":
      if (!chosen()) askHero();
      else tavern();
      return;
    case "profile": {
      const latest = currentPlayer.lastFight?.language === "uk" ? currentPlayer.lastFight : undefined;
      const tally = `Перемоги — ${currentPlayer.wins} · Поразки — ${currentPlayer.losses} · Нічиї — ${currentPlayer.draws}`;
      say(`${fighterName(currentPlayer)}\n${tally}${latest ? `\n\nОстанній бій\n${latest.summary}` : "\n\nЛітопис поки порожній. Після бою запис з’явиться тут."}`,
        latest ? [[button("Ходи останнього бою", `log:${latest.id}:0`)], ...menu] : menu);
      return;
    }
    case "story":
      say([world.story.title, ...world.story.prologue].join("\n\n"));
      return;
    case "help":
      say(["Обери героя в корчмі. Раунд закінчується сам, а літописець записує хід.", ...combatRules, doublesNote].join("\n\n"));
      return;
    default:
      if (!chosen()) {
        say(`Помрок\n\n${world.story.hook}`);
        askHero();
        return;
      }
      say(`Помрок\n\n${world.story.hook}\n\nЗараз ти ведеш ${fighterName(currentPlayer)}.`);
  }
}
