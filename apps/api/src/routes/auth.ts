import { Router } from "express";
import {
  authResponseSchema,
  loginRequestSchema,
  signupRequestSchema,
} from "@krikbuzz/contracts";
import { hashPassword, signAuthToken, verifyPassword } from "../lib/auth";
import { prisma } from "../lib/prisma";

export const authRouter = Router();

authRouter.post("/signup", async (req, res, next) => {
  try {
    const parsed = signupRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid signup request" });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const name = parsed.data.name.trim();

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      res.status(409).json({ error: "Email already in use" });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await prisma.user.create({
      data: { email, name, passwordHash, role: "FAN" },
      select: { id: true, email: true, name: true, role: true },
    });

    const user = { id: created.id, email: created.email, name: created.name, role: created.role };
    const token = signAuthToken(user);
    res.status(201).json(authResponseSchema.parse({ token, user }));
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      res.status(409).json({ error: "Email already in use" });
      return;
    }
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid login request" });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const found = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
    if (!found || !(await verifyPassword(parsed.data.password, found.passwordHash))) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const user = { id: found.id, email: found.email, name: found.name, role: found.role };
    const token = signAuthToken(user);
    res.json(authResponseSchema.parse({ token, user }));
  } catch (err) {
    next(err);
  }
});