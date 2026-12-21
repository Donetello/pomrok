"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { applyEquipment, type Catalog, type Fighter, type Mode, type PracticeRound, type Step } from "../shared/game";
import { equipmentOptions, fleeButton, MAX_TRICKS, roundLabel, trickButtons } from "../shared/uk";

const marks: Record<string, string> = { shield: "⬟", swords: "⚔", flame: "✦", skull: "☠", moon: "☾" };
const storageKey = "pomrok.practice";

function Mark({ name }: { name: string }) {
  return <span className="mark" aria-hidden="true">{marks[name] || "◆"}</span>;
}

function Health({ fighter, hp, other = false }: { fighter: Fighter; hp: number; other?: boolean }) {
  return (
    <div className={other ? "health other" : "health"}>
      <div className="health-label"><strong>{fighter.name}</strong><span>{hp}/{fighter.hp} ОЗ</span></div>
      <div className="health-track">
        <div className="health-fill" style={{ width: `${100 * hp / fighter.hp}%` }} />
      </div>
    </div>
  );
}

type SavedPractice = { heroId: string; equipment: "trail" | "heavy" | "light"; chosen: boolean };

function subscribePractice() {
  return () => undefined;
}

function readPractice() {
  return window.localStorage.getItem(storageKey);
}

function parsePractice(raw: string | null): SavedPractice | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as SavedPractice;
  } catch {
    return undefined;
  }
}

export function Arena({ catalog }: { catalog: Catalog }) {
  const stored = parsePractice(useSyncExternalStore(subscribePractice, readPractice, () => null));
  const [mode, setMode] = useState<Mode>("dungeon");
  const [selectedByMode, setSelectedByMode] = useState({
    dungeon: catalog.dungeon[0].id, bot: catalog.bot[0].id,
  });
  const [heroOverride, setHeroOverride] = useState<string>();
  const [equipmentOverride, setEquipmentOverride] = useState<SavedPractice["equipment"]>();
  const [chosenOverride, setChosenOverride] = useState<boolean>();
  const [session, setSession] = useState<PracticeRound>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [leftMs, setLeftMs] = useState(0);
  const entries = catalog[mode];
  const selected = entries.find((entry) => entry.id === selectedByMode[mode]) ?? entries[0];
  const savedHero = stored && catalog.heroes.some((entry) => entry.id === stored.heroId) ? stored.heroId : undefined;
  const heroId = heroOverride ?? savedHero ?? catalog.heroes[0].id;
  const equipment = equipmentOverride ?? stored?.equipment ?? "trail";
  const chosen = chosenOverride ?? Boolean(stored?.chosen);
  const hero = catalog.heroes.find((entry) => entry.id === heroId) ?? catalog.heroes[0];
  const geared = applyEquipment(hero, equipment);
  const complete = !!session?.done;
  const currentHp = session?.hp ?? [geared.hp, selected.opponent.hp];
  const gear = equipmentOptions.find((entry) => entry.id === equipment) ?? equipmentOptions[0];

  useEffect(() => {
    if (!chosen) return;
    window.localStorage.setItem(storageKey, JSON.stringify({ heroId, equipment, chosen }));
  }, [heroId, equipment, chosen]);

  function clearFight() {
    setSession(undefined);
    setSteps([]);
    setError("");
  }

  async function postPractice(body: object) {
    const response = await fetch("/api/practice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message ?? "Не вдалося розпочати бій. Спробуй ще раз.");
    return payload as PracticeRound;
  }

  async function startFight() {
    if (!chosen) {
      setError("Спочатку обери героя.");
      return;
    }
    clearFight();
    setPending(true);
    try {
      const body = await postPractice({ heroId, mode, encounterId: selected.id, equipment, interactive: true });
      setSession(body);
      setSteps(body.steps);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не вдалося розпочати бій. Спробуй ще раз.");
    } finally {
      setPending(false);
    }
  }

  const chooseAction = useCallback(async (action: string) => {
    if (!session || session.done) return;
    setPending(true);
    setError("");
    try {
      const body = await postPractice({ sessionId: session.sessionId, action });
      setSession(body);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не вдалося взяти трюк. Спробуй ще раз.");
    } finally {
      setPending(false);
    }
  }, [session]);

  const resolveRound = useCallback(async () => {
    if (!session || session.done) return;
    setPending(true);
    setError("");
    try {
      const body = await postPractice({ sessionId: session.sessionId, resolve: true });
      setSession(body);
      setSteps((previous) => [...previous, ...body.steps]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не вдалося завершити раунд. Спробуй ще раз.");
    } finally {
      setPending(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session || session.done || pending || !session.deadline) return;
    const tick = () => setLeftMs(Math.max(0, session.deadline! - Date.now()));
    tick();
    const interval = window.setInterval(tick, 250);
    const timeout = window.setTimeout(() => {
      void resolveRound();
    }, Math.max(0, session.deadline - Date.now()) + 40);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [session, pending, resolveRound]);

  const busy = pending || (!!session && !complete);

  return (
    <section className="arena" id="battleground" aria-labelledby="arena-title">
      <div className="section-header">
        <h2 id="arena-title">Обери, куди рушиш</h2>
        <div className="mode-picker" aria-label="Вид бою" role="group">
          {(["dungeon", "bot"] as const).map((option) => (
            <button key={option} type="button" disabled={busy} aria-pressed={mode === option} onClick={() => {
              if (mode === option) return;
              clearFight();
              setMode(option);
            }}>
              {option === "dungeon" ? "Лісові пригоди" : "Двобої"}
            </button>
          ))}
        </div>
      </div>
      <div className="encounters" aria-label="Зустрічі" role="group">
        {entries.map((entry) => (
          <button className="encounter" key={entry.id} data-mark={entry.mark} aria-pressed={entry.id === selected.id}
            disabled={busy} onClick={() => {
              if (entry.id === selected.id) return;
              clearFight();
              setSelectedByMode((previous) => ({ ...previous, [mode]: entry.id }));
            }}>
            <span className="card-top"><Mark name={entry.mark} /><span className="difficulty">{entry.difficulty}</span></span>
            <span className="encounter-name">{entry.name}</span>
            <span className="encounter-description">{entry.description}</span>
          </button>
        ))}
      </div>
      <div className="preparation">
        <section className="panel hero-panel">
          <h3>{chosen ? `Ти · ${hero.name}` : "Спочатку обери героя"}</h3>
          <p className="hero-description">Тінь пана Помрока вміє ставити двійників, тож різні гравці можуть вести однакових героїв. Ім’я й опис героя не змінюються.</p>
          <div className="hero-choices" aria-label="Вибір героя" role="group">
            {catalog.heroes.map((entry) => (
              <button key={entry.id} aria-pressed={hero.id === entry.id} disabled={busy} onClick={() => {
                if (hero.id === entry.id && chosen) return;
                clearFight();
                setHeroOverride(entry.id);
                setChosenOverride(true);
              }}>
                <Mark name={entry.mark} /><span>{entry.name}</span>
              </button>
            ))}
          </div>
          <p className="hero-description">{hero.description}</p>
          <div className="hero-choices" aria-label="Оснащення" role="group">
            {equipmentOptions.map((entry) => (
              <button key={entry.id} type="button" aria-pressed={equipment === entry.id} disabled={busy || !chosen} onClick={() => {
                if (equipment === entry.id) return;
                clearFight();
                setEquipmentOverride(entry.id);
              }}>
                {entry.label}
              </button>
            ))}
          </div>
          <p className="hero-description">{gear.note}</p>
          <dl className="stats">
            <div><dt>Здоров’я</dt><dd>{geared.hp}</dd></div>
            <div><dt>Удар</dt><dd>{geared.attack}</dd></div>
            <div><dt>Броня</dt><dd>{geared.armor}</dd></div>
            <div><dt>Швидкість</dt><dd>{geared.speed}</dd></div>
          </dl>
        </section>
        <section className="panel fight-panel" aria-label="Бій">
          <div className="fight-heading">
            <h3>{session ? (complete ? "Підсумок бою" : "Бій триває") : "Перед боєм"}</h3>
            <span className="fight-tag">{session && !complete ? `${Math.ceil(leftMs / 1000)} с` : session ? roundLabel(session.round) : "До 12 раундів"}</span>
          </div>
          <div className="matchup">
            <Health fighter={session?.left ?? geared} hp={currentHp[0]} />
            <span className="versus" aria-hidden="true">проти</span>
            <Health fighter={selected.opponent} hp={currentHp[1]} other />
          </div>
          <div className="fight-controls">
            {session && !complete ? <>
              {trickButtons.map(({ id, label }) => {
                const used = session.usedTricks ?? [];
                const spent = used.includes(id) || used.length >= MAX_TRICKS;
                return (
                  <button key={id} className="secondary-button" disabled={pending || spent || Boolean(session.committed)} aria-pressed={session.committed === id} onClick={() => chooseAction(id)}>{label}</button>
                );
              })}
              {session.canFlee && (
                <button className="secondary-button" disabled={pending || Boolean(session.committed)} aria-pressed={session.committed === fleeButton.id} onClick={() => chooseAction(fleeButton.id)}>{fleeButton.label}</button>
              )}
            </> : (
              <button className="fight-button" disabled={pending || !chosen} onClick={startFight}>
                <span aria-hidden="true">⚔</span> {pending ? "Починаємо бій…" : session ? "Битися ще раз" : "До бою"}
              </button>
            )}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      </div>
      {session && (
        <section className="panel replay" aria-labelledby="replay-title">
          <div className="fight-heading"><h3 id="replay-title">Літопис бою</h3><span className="fight-tag">{roundLabel(complete ? session.round : steps.at(-1)?.round ?? 0)}</span></div>
          {complete && session.summary && <p className="result" role="status">{session.summary}</p>}
          {complete && session.aftermath && <p className="aftermath">{session.aftermath}</p>}
          {complete && <p className="aftermath">Запис лишається в літописі бою на цій сторінці, доки не почнеш новий бій.</p>}
          <ol className="turns">
            {steps.slice().reverse().map((step, index) => (
              <li key={steps.length - index - 1}>
                <span className="turn-round">{roundLabel(step.round)}</span>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}
