import crypto from "node:crypto";
import { prisma } from "../lib/prisma";

const DEFAULT_COMMENTARY_MODEL = "gemini-2.5-flash";
const DEFAULT_COMMENTARY_TIMEOUT_MS = 3500;

export interface BallCommentaryInput {
  id: string;
  matchId: string;
  innings: number;
  overNumber: number;
  ballNumber: number;
  strikerName?: string | null;
  bowlerName?: string | null;
  batsmanRuns: number;
  extrasRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType?: string | null;
  isBoundaryFour?: boolean;
  isBoundarySix?: boolean;
}

export interface CommentaryBroadcastEvent {
  type: "commentary";
  matchId: string;
  ballId: string;
  innings: number;
  overNumber: number;
  ballNumber: number;
  commentary: string;
  source: "gemini" | "fallback";
}

type CommentaryListener = (matchId: string, event: CommentaryBroadcastEvent) => void;

function parseTimeoutMs(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 500 && parsed <= 30000
    ? parsed
    : DEFAULT_COMMENTARY_TIMEOUT_MS;
}

function cleanCommentaryText(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim()
    .slice(0, 220);
}

export function buildDeterministicCommentary(ball: BallCommentaryInput): string {
  const striker = ball.strikerName?.trim() || "The batter";
  const bowler = ball.bowlerName?.trim() || "The bowler";
  const overLabel = `${ball.overNumber}.${ball.ballNumber}`;

  if (ball.isWicket) {
    const kind = ball.wicketType?.trim() ? ` (${ball.wicketType.trim()})` : "";
    return `Wicket at ${overLabel}! ${bowler} dismisses ${striker}${kind}.`;
  }
  if (ball.isBoundarySix || ball.batsmanRuns >= 6) {
    return `Massive hit! ${striker} sends ${bowler} sailing over the rope for six.`;
  }
  if (ball.isBoundaryFour || ball.batsmanRuns === 4) {
    return `Crisp boundary! ${striker} threads the gap off ${bowler} for four.`;
  }
  if (ball.totalRuns === 0) {
    return `Dot ball at ${overLabel}. ${bowler} keeps ${striker} quiet.`;
  }
  if (ball.extrasRuns > 0 && ball.batsmanRuns === 0) {
    return `${ball.extrasRuns} extra${ball.extrasRuns === 1 ? "" : "s"} conceded by ${bowler} at ${overLabel}.`;
  }
  return `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"} at ${overLabel} as ${striker} works ${bowler} away.`;
}

class BallCommentaryService {
  private listeners = new Set<CommentaryListener>();
  private inFlight = new Set<string>();

  onCommentary(listener: CommentaryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitCommentary(matchId: string, event: CommentaryBroadcastEvent): void {
    for (const listener of this.listeners) {
      listener(matchId, event);
    }
  }

  enqueueForBall(ball: BallCommentaryInput): void {
    if (this.inFlight.has(ball.id)) return;
    this.inFlight.add(ball.id);

    void this.generateAndPersist(ball).finally(() => {
      this.inFlight.delete(ball.id);
    });
  }

  async generateAndPersist(ball: BallCommentaryInput): Promise<CommentaryBroadcastEvent> {
    const fallbackText = buildDeterministicCommentary(ball);
    let commentary = fallbackText;
    let source: "gemini" | "fallback" = "fallback";
    const ballHash = crypto.createHash("sha256").update(ball.id).digest("hex").slice(0, 8);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_COMMENTARY_MODEL?.trim() || DEFAULT_COMMENTARY_MODEL;
    const timeoutMs = parseTimeoutMs(process.env.GEMINI_COMMENTARY_TIMEOUT_MS);

    if (apiKey) {
      try {
        const facts = {
          innings: ball.innings,
          over: ball.overNumber,
          ball: ball.ballNumber,
          striker: ball.strikerName ?? "unknown",
          bowler: ball.bowlerName ?? "unknown",
          batsmanRuns: ball.batsmanRuns,
          extrasRuns: ball.extrasRuns,
          totalRuns: ball.totalRuns,
          isWicket: ball.isWicket,
          wicketType: ball.wicketType ?? null,
        };

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text:
                    "Write ONE short, engaging cricket commentary line using ONLY the provided ball JSON. " +
                    "Never invent stats, past events, or player records. No markdown or quotes.",
                },
              ],
            },
            contents: [{ role: "user", parts: [{ text: JSON.stringify(facts) }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 80 },
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const rawText = data.candidates?.[0]?.content?.parts
            ?.map((part) => part.text ?? "")
            .join(" ")
            .trim();
          const cleaned = rawText ? cleanCommentaryText(rawText) : "";
          if (cleaned) {
            commentary = cleaned;
            source = "gemini";
          }
        } else {
          console.warn(
            JSON.stringify({
              level: "warn",
              msg: "ball_commentary_http_error",
              ballHash,
              status: res.status,
            })
          );
        }
      } catch (err) {
        console.warn(
          JSON.stringify({
            level: "warn",
            msg: "ball_commentary_fallback",
            ballHash,
            errName: err instanceof Error ? err.name : "unknown_error",
          })
        );
      }
    }

    try {
      await prisma.ball.update({
        where: { id: ball.id },
        data: {
          commentary,
        },
      });
    } catch (dbErr) {
      console.warn(
        JSON.stringify({
          level: "warn",
          msg: "ball_commentary_persist_failed",
          ballHash,
          errName: dbErr instanceof Error ? dbErr.name : "unknown_error",
        })
      );
    }

    const event: CommentaryBroadcastEvent = {
      type: "commentary",
      matchId: ball.matchId,
      ballId: ball.id,
      innings: ball.innings,
      overNumber: ball.overNumber,
      ballNumber: ball.ballNumber,
      commentary,
      source,
    };

    this.emitCommentary(ball.matchId, event);
    return event;
  }
}

export const ballCommentaryService = new BallCommentaryService();