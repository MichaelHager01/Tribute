/** Cookie that holds the dev-only fast-Games switch ("1" on, "0" off). */
export const FAST_GAMES_COOKIE = "tribute_dev_fast_games";

/** The switch exists only on a development server; production and test builds never see it. */
export function fastGamesAvailable(nodeEnv: string | undefined): boolean {
  return nodeEnv === "development";
}

/**
 * Whether fast Games are on: the in-app switch (cookie) wins, otherwise the
 * TRIBUTE_FAST_GAMES env flag is the default. Always off outside development.
 */
export function resolveFastGames(input: { nodeEnv: string | undefined; envFlag: string | undefined; cookie: string | undefined }): boolean {
  if (!fastGamesAvailable(input.nodeEnv)) return false;
  if (input.cookie === "1") return true;
  if (input.cookie === "0") return false;
  return input.envFlag === "1";
}
