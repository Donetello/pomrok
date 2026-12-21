import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import type {
  Catalog, Encounter, Fighter, PracticeActRequest, PracticeRequest, PracticeResolveRequest, PracticeRound, PracticeSessionRequest, World,
} from "../shared/game.ts";
import { MAX_ROUNDS } from "../shared/uk.ts";
import {
  applyEquipment, canUseTrick, encounterAftermath, fightEncounter, finishLiveFight, isFightMove, liveFightDone,
  monsterOverwhelms, playLiveRound, startLiveFight, type FightMove, type LiveFight,
} from "./combat.ts";
import { ROUND_WINDOW_MS } from "../shared/uk.ts";
import { observeFastify, type ApiMetrics } from "./monitoring.ts";

type Session = {
  live: LiveFight;
  hero: Fighter;
  encounter: Encounter;
  mode: PracticeRequest["mode"];
  deadline: number;
  pending?: FightMove;
};

function snapshot(sessionId: string, session: Session, fromStep: number): PracticeRound {
  const done = liveFightDone(session.live);
  const result = done ? finishLiveFight(session.live, session.hero, session.encounter.opponent) : undefined;
  return {
    sessionId,
    round: session.live.round,
    maxRounds: MAX_ROUNDS,
    done,
    left: session.hero,
    right: session.encounter.opponent,
    hp: [session.live.left.current, session.live.right.current],
    steps: session.live.steps.slice(fromStep),
    summary: result?.summary,
    aftermath: result ? encounterAftermath(result, session.encounter) : undefined,
    winner: result?.winner,
    deadline: done ? undefined : session.deadline,
    committed: done ? undefined : session.pending,
    canFlee: !done && session.mode === "dungeon" && monsterOverwhelms(session.hero, session.encounter.opponent),
    usedTricks: session.live.left.usedTricks ?? [],
  };
}

export function createApi(
  world: World,
  telegramUrl: () => string | undefined = () => undefined,
  isReady: () => boolean = () => true,
  metrics?: ApiMetrics,
  clock: () => number = Date.now,
) {
  const app = Fastify({ logger: true, bodyLimit: 4096 });
  const sessions = new Map<string, Session>();
  if (metrics?.http) observeFastify(app, metrics.http, "api");
  app.get("/health", (_, reply) => {
    const ok = isReady();
    return reply.code(ok ? 200 : 503).send({ ok });
  });
  app.get("/catalog", (): Catalog => ({ ...world, telegramUrl: telegramUrl() }));
  app.post<{ Body: PracticeRequest }>("/practice", {
    schema: {
      body: {
        type: "object",
        required: ["heroId", "mode", "encounterId"],
        additionalProperties: false,
        properties: {
          heroId: { type: "string", maxLength: 24 },
          mode: { type: "string", enum: ["dungeon", "bot"] },
          encounterId: { type: "string", maxLength: 24 },
          equipment: { type: "string", enum: ["trail", "heavy", "light"] },
        },
      },
    },
  }, async ({ body }, reply) => {
    const hero = world.heroes.find(({ id }) => id === body.heroId);
    const encounter = world[body.mode].find(({ id }) => id === body.encounterId);
    if (!hero || !encounter) return reply.code(404).send({ message: "Ця зустріч або цей герой недоступні." });
    const result = fightEncounter(applyEquipment(hero, body.equipment), encounter);
    metrics?.game?.recordPractice(body.mode);
    return result;
  });
  app.post<{ Body: PracticeSessionRequest }>("/practice/session", {
    schema: {
      body: {
        type: "object",
        required: ["heroId", "mode", "encounterId"],
        additionalProperties: false,
        properties: {
          heroId: { type: "string", maxLength: 24 },
          mode: { type: "string", enum: ["dungeon", "bot"] },
          encounterId: { type: "string", maxLength: 24 },
          interactive: { type: "boolean" },
          equipment: { type: "string", enum: ["trail", "heavy", "light"] },
        },
      },
    },
  }, async ({ body }, reply) => {
    const found = world.heroes.find(({ id }) => id === body.heroId);
    const encounter = world[body.mode].find(({ id }) => id === body.encounterId);
    if (!found || !encounter) return reply.code(404).send({ message: "Ця зустріч або цей герой недоступні." });
    const hero = applyEquipment(found, body.equipment);
    const sessionId = randomUUID();
    const session: Session = {
      live: startLiveFight(hero, encounter.opponent),
      hero,
      encounter,
      mode: body.mode,
      deadline: clock() + ROUND_WINDOW_MS,
    };
    sessions.set(sessionId, session);
    metrics?.game?.recordPractice(body.mode);
    return snapshot(sessionId, session, 0);
  });
  app.post<{ Body: PracticeActRequest }>("/practice/act", {
    schema: {
      body: {
        type: "object",
        required: ["sessionId", "action"],
        additionalProperties: false,
        properties: {
          sessionId: { type: "string", maxLength: 36 },
          action: { type: "string", enum: ["none", "aim", "brace", "brew", "gambit", "flee"] },
        },
      },
    },
  }, async ({ body }, reply) => {
    const session = sessions.get(body.sessionId);
    if (!session || !isFightMove(body.action)) {
      return reply.code(404).send({ message: "Цей бій уже завершено або його не знайдено." });
    }
    if (liveFightDone(session.live)) return snapshot(body.sessionId, session, session.live.steps.length);
    if (clock() >= session.deadline) {
      return reply.code(409).send({ message: "Раунд уже закінчується. Зачекай на удар." });
    }
    if (body.action === "flee" && (session.mode !== "dungeon" || !monsterOverwhelms(session.hero, session.encounter.opponent))) {
      return reply.code(409).send({ message: "Утеча тут не допоможе." });
    }
    if (body.action !== "none" && body.action !== "flee" && !canUseTrick(session.live.left, body.action)) {
      return reply.code(409).send({ message: "Цей трюк у цьому бою вже недоступний." });
    }
    session.pending = body.action;
    return snapshot(body.sessionId, session, session.live.steps.length);
  });
  app.post<{ Body: PracticeResolveRequest }>("/practice/resolve", {
    schema: {
      body: {
        type: "object",
        required: ["sessionId"],
        additionalProperties: false,
        properties: { sessionId: { type: "string", maxLength: 36 } },
      },
    },
  }, async ({ body }, reply) => {
    const session = sessions.get(body.sessionId);
    if (!session) return reply.code(404).send({ message: "Цей бій уже завершено або його не знайдено." });
    if (liveFightDone(session.live)) return snapshot(body.sessionId, session, session.live.steps.length);
    if (clock() < session.deadline) {
      return reply.code(409).send({ message: "Раунд ще триває." });
    }
    const fromStep = session.live.steps.length;
    playLiveRound(session.live, session.pending ?? "none", undefined);
    session.pending = undefined;
    session.deadline = clock() + ROUND_WINDOW_MS;
    if (liveFightDone(session.live)) sessions.delete(body.sessionId);
    return snapshot(body.sessionId, session, fromStep);
  });
  return app;
}
