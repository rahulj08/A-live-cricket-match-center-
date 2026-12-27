import bcrypt from "bcrypt";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { PublicUser } from "@krikbuzz/contracts";
import { getEnv } from "../env";

export interface JwtUserPayload {
  sub: string;
  email: string;
  name: string;
  role: "FAN" | "ADMIN";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAuthToken(user: PublicUser): string {
  const env = getEnv();
  const payload: JwtUserPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): PublicUser {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof decoded.sub !== "string" ||
    typeof decoded.email !== "string" ||
    typeof decoded.name !== "string" ||
    (decoded.role !== "FAN" && decoded.role !== "ADMIN")
  ) {
    throw new Error("Invalid token payload");
  }
  return {
    id: decoded.sub,
    email: decoded.email,
    name: decoded.name,
    role: decoded.role,
  };
}