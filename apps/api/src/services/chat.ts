import { prisma } from "../lib/prisma";
import { moderateChatMessage, sanitizeChatText, type ModerationCategory } from "./chatModeration";

type ChatBroadcastListener = (matchId: string, payload: ChatBroadcastEvent) => void;

export interface ChatBroadcastEvent {
  type: "chat:message";
  matchId: string;
  message: {
    id: string;
    matchId: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  };
}

export type SendChatResult =
  | { ok: true; message: ChatBroadcastEvent["message"] }
  | { ok: false; code: "NOT_FOUND"; error: string }
  | { ok: false; code: "RATE_LIMITED"; error: string; retryAfterSec: number }
  | { ok: false; code: "DUPLICATE_SPAM"; error: string }
  | { ok: false; code: "BLOCKED"; error: string; categories: ModerationCategory[] };

const WINDOW_MS = 10_000;
const MAX_MSGS_PER_WINDOW = 5;
const DUPLICATE_WINDOW_MS = 15_000;

class ChatService {
  private listeners = new Set<ChatBroadcastListener>();
  private userTimestamps = new Map<string, number[]>();
  private recentUserTexts = new Map<string, { text: string; at: number }>();

  onChatMessage(listener: ChatBroadcastListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChatMessage(matchId: string, event: ChatBroadcastEvent): void {
    for (const listener of this.listeners) {
      listener(matchId, event);
    }
  }

  private checkRateLimit(userId: string, now: number): { allowed: boolean; retryAfterSec: number } {
    const prev = (this.userTimestamps.get(userId) ?? []).filter((ts) => now - ts < WINDOW_MS);
    if (prev.length >= MAX_MSGS_PER_WINDOW) {
      const oldest = prev[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
      this.userTimestamps.set(userId, prev);
      return { allowed: false, retryAfterSec };
    }
    prev.push(now);
    this.userTimestamps.set(userId, prev);
    return { allowed: true, retryAfterSec: 0 };
  }

  private checkDuplicateSpam(userId: string, normalizedText: string, now: number): boolean {
    const last = this.recentUserTexts.get(userId);
    if (last && last.text === normalizedText && now - last.at < DUPLICATE_WINDOW_MS) {
      return true;
    }
    this.recentUserTexts.set(userId, { text: normalizedText, at: now });
    return false;
  }

  async sendMessage(matchId: string, userId: string, rawText: string): Promise<SendChatResult> {
    const match = await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } });
    if (!match) {
      return { ok: false, code: "NOT_FOUND", error: "Match not found" };
    }

    const cleanText = sanitizeChatText(rawText);
    const now = Date.now();

    const rate = this.checkRateLimit(userId, now);
    if (!rate.allowed) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        error: "Rate limit exceeded: maximum 5 messages per 10 seconds",
        retryAfterSec: rate.retryAfterSec,
      };
    }

    if (this.checkDuplicateSpam(userId, cleanText.toLowerCase(), now)) {
      return {
        ok: false,
        code: "DUPLICATE_SPAM",
        error: "Duplicate message detected; please avoid spamming",
      };
    }

    const decision = await moderateChatMessage(cleanText);
    if (!decision.allowed) {
      return {
        ok: false,
        code: "BLOCKED",
        error: decision.reason,
        categories: decision.categories,
      };
    }

    const saved = await prisma.chatMessage.create({
      data: {
        matchId,
        userId,
        text: cleanText,
      },
      include: { user: { select: { name: true } } },
    });

    const message = {
      id: saved.id,
      matchId: saved.matchId,
      userId: saved.userId,
      userName: saved.user.name,
      text: saved.text,
      createdAt: saved.createdAt.toISOString(),
    };

    // Broadcast ONLY after successful moderation and DB persistence
    this.emitChatMessage(matchId, { type: "chat:message", matchId, message });

    return { ok: true, message };
  }

  async listRecentMessages(matchId: string, limit = 50): Promise<ChatBroadcastEvent["message"][]> {
    const rows = await prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 100),
      include: { user: { select: { name: true } } },
    });

    return rows.map((r) => ({
      id: r.id,
      matchId: r.matchId,
      userId: r.userId,
      userName: r.user.name,
      text: r.text,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

export const chatService = new ChatService();