import { logger } from "../lib/logger";
import { buildMatchStatsFactPack } from "./matchStats";

const DEFAULT_ASK_MODEL = "gemini-2.5-flash";
const DEFAULT_ASK_TIMEOUT_MS = 4000;

function parseTimeoutMs(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 500 && parsed <= 30000
    ? parsed
    : DEFAULT_ASK_TIMEOUT_MS;
}

export async function answerMatchQuestion(
  matchId: string,
  question: string
): Promise<{ answer: string }> {
  const cleanQuestion = question.trim();
  const pack = await buildMatchStatsFactPack(matchId, cleanQuestion || question);

  if (!pack.hasData || pack.intent === "unsupported_topic" || pack.intent === "insufficient_data") {
    return { answer: pack.deterministicAnswer };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { answer: pack.deterministicAnswer };
  }

  const model = process.env.GEMINI_ASK_MODEL?.trim() || DEFAULT_ASK_MODEL;
  const timeoutMs = parseTimeoutMs(process.env.GEMINI_ASK_TIMEOUT_MS);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text:
                "Rewrite the verified cricket match answer into 1-2 crisp sentences. " +
                "Never alter numbers, player names, scores, overs, or invent facts. " +
                "If data is unavailable, preserve that exact limitation.",
            },
          ],
        },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify({
                  matchId,
                  question: cleanQuestion || question,
                  intent: pack.intent,
                  verifiedAnswer: pack.deterministicAnswer,
                }),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 140,
        },
      }),
    });

    if (!res.ok) {
      logger.error("askMatch gemini request failed, using deterministic fallback", {
        matchId,
        status: res.status,
      });
      return { answer: pack.deterministicAnswer };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rewritten = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join(" ")
      .trim();

    return { answer: rewritten || pack.deterministicAnswer };
  } catch (error: unknown) {
    logger.error("askMatch gemini error, using deterministic fallback", {
      matchId,
      error: error instanceof Error ? error.message : "unknown",
    });
    return { answer: pack.deterministicAnswer };
  }
}