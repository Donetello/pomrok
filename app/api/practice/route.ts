import { gameApi } from "../../game-api";

const MAX_BYTES = 4096;
const tooLarge = () => Response.json({ message: "Запит на бій завеликий." }, { status: 413 });

async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return { error: tooLarge() };
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  if (reader) {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        return { error: tooLarge() };
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
  }
  return { body };
}

async function proxy(path: "/practice" | "/practice/session" | "/practice/act" | "/practice/resolve", body: string, missing: string) {
  const response = await gameApi(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!response.ok) {
    const message = response.status === 404 ? missing : "Не вдалося почати бій. Спробуй ще раз.";
    return Response.json({ message }, { status: response.status });
  }
  return Response.json(await response.json());
}

export async function POST(request: Request) {
  try {
    const payload = await readBody(request);
    if (payload.error) return payload.error;
    const parsed = JSON.parse(payload.body || "{}") as { sessionId?: string; action?: string };
    if (parsed.sessionId && parsed.action) {
      return proxy("/practice/act", payload.body ?? "", "Цей бій уже завершено або його не знайдено.");
    }
    if (parsed.sessionId && (parsed as { resolve?: boolean }).resolve) {
      return proxy("/practice/resolve", payload.body ?? "", "Цей бій уже завершено або його не знайдено.");
    }
    if (parsed.sessionId === undefined && "heroId" in parsed) {
      const interactive = (parsed as { interactive?: boolean }).interactive;
      return proxy(interactive ? "/practice/session" : "/practice", payload.body ?? "", "Ця зустріч або цей герой недоступні.");
    }
    return proxy("/practice", payload.body ?? "", "Ця зустріч або цей герой недоступні.");
  } catch {
    return Response.json({ message: "Бій поки недоступний. Спробуй трохи згодом." }, { status: 502 });
  }
}
