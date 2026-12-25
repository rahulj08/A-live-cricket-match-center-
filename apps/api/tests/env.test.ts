import { afterEach, describe, expect, it } from "vitest";
import { getEnv, resetEnvCache } from "../src/env";

describe("environment", () => {
  afterEach(() => {
    process.env.JWT_SECRET = "test-jwt-secret-change-me";
    resetEnvCache();
  });

  it("rejects a missing JWT secret", () => {
    delete process.env.JWT_SECRET;
    resetEnvCache();

    expect(() => getEnv()).toThrow(/JWT_SECRET/);
  });

  it("loads the test environment", () => {
    resetEnvCache();
    const env = getEnv();

    expect(env.NODE_ENV).toBe("test");
    expect(env.PORT).toBe(4000);
    expect(env.ADMIN_EMAIL).toBe("admin@krikbuzz.live");
    expect(env.SIMULATION_INTERVAL_MS).toBeLessThanOrEqual(3000);
  });
});
