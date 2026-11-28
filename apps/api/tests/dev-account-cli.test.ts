import { describe, expect, it } from "vitest";
import {
  assertDevelopmentEnvironment,
  assertNoSecretCliArgs,
  parseCliArgs,
} from "../scripts/dev-account-cli.js";
import { resetEnvCacheForTest } from "../src/config/env.js";

describe("Development Account CLI Security Guards", () => {
  it("rejects password flags on the command line to protect shell history and process tables", () => {
    expect(() => assertNoSecretCliArgs(["reset-password", "--password", "Example1234"])).toThrow(
      /never pass passwords on the command line/i,
    );
    expect(() => assertNoSecretCliArgs(["reset-password", "--password=Example1234"])).toThrow(
      /never pass passwords on the command line/i,
    );
    expect(() => assertNoSecretCliArgs(["bootstrap-admin", "-p", "Example1234"])).toThrow(
      /never pass passwords on the command line/i,
    );
  });

  it("parses safe non-secret CLI arguments cleanly", () => {
    const parsed = parseCliArgs([
      "bootstrap-admin",
      "--email",
      "eozka.hq@gmail.com",
      "--name",
      "EOZKA Administrator",
    ]);
    expect(parsed).toEqual({
      command: "bootstrap-admin",
      email: "eozka.hq@gmail.com",
      fullName: "EOZKA Administrator",
      provisionOnly: false,
    });
  });

  it("blocks execution when NODE_ENV is production", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      resetEnvCacheForTest();
      expect(() => assertDevelopmentEnvironment()).toThrow(/NODE_ENV=production/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      resetEnvCacheForTest();
    }
  });
});
