# UI: Hardest round after a defeat by a training bot

Belongs to `spec.md` (SPEC-01). Source: the text of request UKI-57 and the result message the bot sends today (`server/telegram-game.ts`). There are no mockups.

## 1. Result message after a defeat by a training bot

One Telegram message, plain text. `<...>` marks a value.

```text
Перемога — <opponent>. Раундів — <R>. <player> 0/<max> ОЗ · <opponent> <health>/<max> ОЗ.
Раунд <N>: <start> → <end> ОЗ

<closing text of the encounter for a defeat>

[Ходи бою]
[Лісові пригоди] [Двобої]
[Обрати героя] [Мій літопис]
[Куди подівся світанок]
```

Example with real texts:

```text
Перемога — Баба Жарина. Раундів — 5. @olena 0/37 ОЗ · Баба Жарина 12/44 ОЗ.
Раунд 4: 18 → 7 ОЗ

Жарина струсила борошно з рукава. «Нічого. Перша паляниця теж інколи горить».
```

| Element | Text | New or as today |
|---|---|---|
| Summary | as today | as today |
| Hardest-round line | `Раунд <N>: <start> → <end> ОЗ`, on the line right after the summary, no blank line between them | new |
| Closing text | the encounter's `defeat` text, after one blank line | as today |
| Buttons | the same buttons in the same order | as today |

| State | What the player sees |
|---|---|
| The hardest round is known | the message above |
| No round with a loss, or insufficient data | the message without the hardest-round line: summary, one blank line, closing text; no empty line in its place and no explanation |

There is no loading or error state: the message is sent complete, once the fight is over.

## 2. Where the line does not appear

This section only explains; the criteria are AC-9 to AC-15 in `spec.md`.

- Result messages after a victory, a drawn fight, a story fight and PvP.
- The full log behind "Ходи бою".
- "Останній бій" in `/profile`.
- The web practice page.
