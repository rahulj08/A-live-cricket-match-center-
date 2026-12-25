import bcrypt from "bcrypt";
import { afterAll, describe, expect, it } from "vitest";
import { seed } from "../../prisma/seed";
import { getEnv } from "../../src/env";
import { prisma } from "../../src/lib/prisma";

const runDatabaseTests = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!runDatabaseTests)("seed", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates the admin and the demo match", async () => {
    const env = getEnv();
    const result = await seed();

    expect(result).toEqual({
      adminEmail: env.ADMIN_EMAIL,
      matchId: "demo",
    });

    const admin = await prisma.user.findUnique({ where: { email: env.ADMIN_EMAIL } });
    expect(admin?.role).toBe("ADMIN");
    expect(admin?.name).toBe("Krikbuzz Admin");
    expect(admin?.passwordHash).not.toBe(env.ADMIN_PASSWORD);
    await expect(bcrypt.compare(env.ADMIN_PASSWORD, admin?.passwordHash ?? "")).resolves.toBe(true);

    const match = await prisma.match.findUnique({
      where: { id: "demo" },
      include: { counter: true },
    });
    expect(match).toMatchObject({
      id: "demo",
      teamA: "Emerald XI",
      teamB: "Charcoal XI",
      venue: "Krikbuzz Ground",
      format: "T20",
      status: "LIVE",
    });
    expect(match?.counter?.nextSeq).toBe(1);

    await seed();
    const admins = await prisma.user.count({ where: { email: env.ADMIN_EMAIL } });
    const matches = await prisma.match.count({ where: { id: "demo" } });
    expect(admins).toBe(1);
    expect(matches).toBe(1);
  });
});
