import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

describe("auth routes validation", () => {
  const app = createApp();

  it("rejects invalid signup payload", async () => {
    const res = await request(app).post("/api/auth/signup").send({ email: "bad" });
    expect(res.status).toBe(400);
  });

  it("rejects invalid login payload", async () => {
    const res = await request(app).post("/api/auth/login").send({});
    expect(res.status).toBe(400);
  });
});