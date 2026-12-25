import bcrypt from "bcrypt";
import { getEnv } from "../src/env";
import { logger } from "../src/lib/logger";
import { prisma } from "../src/lib/prisma";

const DEMO_MATCH_ID = "demo";

export async function seed(): Promise<{ adminEmail: string; matchId: string }> {
  const env = getEnv();
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);

  await prisma.user.upsert({
    where: { email: env.ADMIN_EMAIL },
    update: {
      passwordHash,
      name: "Krikbuzz Admin",
      role: "ADMIN",
    },
    create: {
      email: env.ADMIN_EMAIL,
      passwordHash,
      name: "Krikbuzz Admin",
      role: "ADMIN",
    },
  });

  await prisma.match.upsert({
    where: { id: DEMO_MATCH_ID },
    update: {
      teamA: "Emerald XI",
      teamB: "Charcoal XI",
      venue: "Krikbuzz Ground",
      format: "T20",
      status: "LIVE",
    },
    create: {
      id: DEMO_MATCH_ID,
      teamA: "Emerald XI",
      teamB: "Charcoal XI",
      venue: "Krikbuzz Ground",
      format: "T20",
      status: "LIVE",
    },
  });

  await prisma.matchCounter.upsert({
    where: { matchId: DEMO_MATCH_ID },
    update: {},
    create: { matchId: DEMO_MATCH_ID, nextSeq: 1 },
  });

  return { adminEmail: env.ADMIN_EMAIL, matchId: DEMO_MATCH_ID };
}

async function main(): Promise<void> {
  const result = await seed();
  logger.info("seed complete", result);
}

if (require.main === module) {
  main()
    .catch((error: unknown) => {
      logger.error("seed failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
