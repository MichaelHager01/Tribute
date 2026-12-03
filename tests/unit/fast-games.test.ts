import { describe, expect, it } from "vitest";
import { fastGamesAvailable, resolveFastGames } from "@/lib/fast-games";

describe("dev fast-Games switch", () => {
  it("exists only on a development server", () => {
    expect(fastGamesAvailable("development")).toBe(true);
    expect(fastGamesAvailable("production")).toBe(false);
    expect(fastGamesAvailable("test")).toBe(false);
    expect(fastGamesAvailable(undefined)).toBe(false);
  });

  it("is always off outside development, whatever the cookie or env say", () => {
    for (const nodeEnv of ["production", "test", undefined]) {
      expect(resolveFastGames({ nodeEnv, envFlag: "1", cookie: "1" })).toBe(false);
    }
  });

  it("uses the in-app switch first, then the TRIBUTE_FAST_GAMES default", () => {
    const nodeEnv = "development";
    expect(resolveFastGames({ nodeEnv, envFlag: undefined, cookie: undefined })).toBe(false);
    expect(resolveFastGames({ nodeEnv, envFlag: "1", cookie: undefined })).toBe(true);
    expect(resolveFastGames({ nodeEnv, envFlag: "1", cookie: "0" })).toBe(false);
    expect(resolveFastGames({ nodeEnv, envFlag: "0", cookie: "1" })).toBe(true);
    expect(resolveFastGames({ nodeEnv, envFlag: undefined, cookie: "yes" })).toBe(false);
  });
});
