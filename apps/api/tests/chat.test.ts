import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/lib/prisma";
import { chatService } from "../src/services/chat";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    match: { findUnique: vi.fn() },
    chatMessage: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

describe("Phase 6 chatService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T12:00:00.000Z"));
    vi.mocked(prisma.match.findUnique).mockResolvedValue({ id: "demo" } as never);
  });

  it("allows and persists a clean message, then broadcasts once", async () => {
    const listener = vi.fn();
    const unsubscribe = chatService.onChatMessage(listener);

    vi.mocked(prisma.chatMessage.create).mockResolvedValue({
      id: "msg-1",
      matchId: "demo",
      userId: "u-rate-ok",
      text: "What a fantastic six!",
      createdAt: new Date("2026-12-26T12:00:00.000Z"),
      user: { name: "Fan One" },
    } as never);

    const res = await chatService.sendMessage("demo", "u-rate-ok", "What a fantastic six!");

    expect(res.ok).toBe(true);
    expect(prisma.chatMessage.create).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("blocks severe abusive message without broadcasting", async () => {
    const listener = vi.fn();
    const unsubscribe = chatService.onChatMessage(listener);

    vi.mocked(prisma.chatMessage.create).mockResolvedValue({ id: "msg-blocked" } as never);

    const res = await chatService.sendMessage("demo", "u-abuse", "madarchod umpire");

    expect(res).toMatchObject({ ok: false, code: "BLOCKED" });
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("enforces max 5 messages per user in a rolling 10-second window", async () => {
    vi.mocked(prisma.chatMessage.create).mockImplementation((async ({
      data,
    }: {
      data: { matchId: string; userId: string; text: string };
    }) => ({
      id: `m-${Math.random()}`,
      matchId: data.matchId,
      userId: data.userId,
      text: data.text,
      createdAt: new Date(),
      user: { name: "Spammer" },
    })) as never);

    for (let i = 1; i <= 5; i += 1) {
      const r = await chatService.sendMessage("demo", "u-spam", `Cheer number ${i}`);
      expect(r.ok).toBe(true);
    }

    const sixth = await chatService.sendMessage("demo", "u-spam", "Cheer number 6");
    expect(sixth).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });
});