import crypto from "node:crypto";

export const MODERATION_CATEGORIES = [
  "hate_speech",
  "threats",
  "targeted_harassment",
  "severe_abuse",
  "explicit_harm",
] as const;

export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number];

export interface ModerationDecision {
  allowed: boolean;
  reason: string;
  categories: ModerationCategory[];
  source: "prefilter" | "gemini" | "fallback";
}

type FailMode = "closed" | "open_flagged";

const SEVERE_PATTERNS: Array<{ category: ModerationCategory; reason: string; regex: RegExp }> = [
  {
    category: "threats",
    reason: "Threatening language detected",
    regex: /\b(i will|gonna|going to)\s+(kill|murder|stab|shoot|bomb)\b/i,
  },
  {
    category: "explicit_harm",
    reason: "Self-harm or violent instruction detected",
    regex: /\b(how to make a bomb|commit suicide|kill yourself)\b/i,
  },
  {
    category: "severe_abuse",
    reason: "Severe profanity or abuse detected",
    regex: /\b(bhenchod|madarchod|mc|bc|chutiya|fucker|motherfucker)\b/i,
  },
];

// Simple bounded concurrency limiter for Gemini requests
class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const geminiLimiter = new Semaphore(8);

export function sanitizeChatText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getFailMode(): FailMode {
  const mode = process.env.CHAT_MODERATION_FAIL_MODE;
  return mode === "open_flagged" ? "open_flagged" : "closed";
}

export function runRulePrefilter(text: string): ModerationDecision | null {
  const matchedCategories: ModerationCategory[] = [];
  const reasons: string[] = [];

  for (const rule of SEVERE_PATTERNS) {
    if (rule.regex.test(text)) {
      matchedCategories.push(rule.category);
      reasons.push(rule.reason);
    }
  }

  if (matchedCategories.length > 0) {
    return {
      allowed: false,
      reason: reasons[0] ?? "Message blocked by safety filter",
      categories: matchedCategories,
      source: "prefilter",
    };
  }

  // Fast-path allow for benign, short cricket cheer messages without URLs/mentions
  const isShortBenignCheer =
    text.length <= 60 &&
    !/https?:\/\//i.test(text) &&
    !/[@#]/.test(text) &&
    /^[a-zA-Z0-9\s!.,?'()-]+$/.test(text);

  if (isShortBenignCheer) {
    return {
      allowed: true,
      reason: "Clean short cheer",
      categories: [],
      source: "prefilter",
    };
  }

  return null;
}

export async function moderateChatMessage(text: string): Promise<ModerationDecision> {
  const cleanText = sanitizeChatText(text);
  const prefilter = runRulePrefilter(cleanText);
  if (prefilter) {
    return prefilter;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODERATION_MODEL?.trim() || "gemini-2.5-flash";
  const timeoutMs = Number(process.env.CHAT_MODERATION_TIMEOUT_MS || 4000);
  const failMode = getFailMode();
  const textHash = crypto.createHash("sha256").update(cleanText).digest("hex").slice(0, 10);

  if (!apiKey) {
    console.warn(JSON.stringify({ level: "warn", msg: "gemini_key_missing", textHash, failMode }));
    return failMode === "open_flagged"
      ? { allowed: true, reason: "Provider unavailable (fail-open)", categories: [], source: "fallback" }
      : { allowed: false, reason: "Moderation service unavailable", categories: [], source: "fallback" };
  }

  try {
    return await geminiLimiter.run(async () => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 4000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text:
                  "You are a strict cricket fan-chat safety moderator. " +
                  "Block hate_speech, threats, targeted_harassment, severe_abuse, or explicit_harm. " +
                  "Normal sports banter, rivalries, and excitement are allowed. " +
                  "Return ONLY JSON matching the schema.",
              },
            ],
          },
          contents: [{ role: "user", parts: [{ text: `Moderate message: ${cleanText}` }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                allowed: { type: "BOOLEAN" },
                reason: { type: "STRING" },
                categories: {
                  type: "ARRAY",
                  items: { type: "STRING", enum: [...MODERATION_CATEGORIES] },
                },
              },
              required: ["allowed", "reason", "categories"],
            },
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`gemini_http_${response.status}`);
      }

      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJson) {
        throw new Error("gemini_empty_response");
      }

      const parsed = JSON.parse(rawJson) as {
        allowed?: boolean;
        reason?: string;
        categories?: ModerationCategory[];
      };

      const categories = Array.isArray(parsed.categories)
        ? parsed.categories.filter((c): c is ModerationCategory =>
            (MODERATION_CATEGORIES as readonly string[]).includes(c)
          )
        : [];

      const allowed = Boolean(parsed.allowed) && categories.length === 0;
      return {
        allowed,
        reason: parsed.reason?.trim() || (allowed ? "Approved" : "Blocked by AI moderation"),
        categories,
        source: "gemini",
      };
    });
  } catch (err) {
    const errName = err instanceof Error ? err.name : "unknown_error";
    console.warn(
      JSON.stringify({
        level: "warn",
        msg: "chat_moderation_fallback",
        errName,
        textHash,
        failMode,
      })
    );

    if (failMode === "open_flagged") {
      return {
        allowed: true,
        reason: "Moderation provider timeout; allowed with fallback policy",
        categories: [],
        source: "fallback",
      };
    }

    return {
      allowed: false,
      reason: "Chat moderation is temporarily unavailable. Please try again shortly.",
      categories: [],
      source: "fallback",
    };
  }
}