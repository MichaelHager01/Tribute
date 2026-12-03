import { drawArena } from "@/content/arenas";
import { STARTING_DISTRICTS } from "@/content/districts";
import { Rng } from "@/game/sim/rng";
import { rollStartingSkills } from "./starting-skills";

/**
 * Rolls district, starting skills, and arena for a new tribute. Deterministic per seed; run
 * server-side. `lastArenaId` is the player's previous arena, which is never drawn again back to
 * back. A district bought with experience is passed as `chosenDistrict`.
 */
export function rollNewTribute(
  seed: number,
  allowedDistricts: readonly number[],
  opts: { lastArenaId?: string | null; chosenDistrict?: number } = {},
) {
  const rng = new Rng(seed);
  const pool = allowedDistricts.filter((d) => (STARTING_DISTRICTS as readonly number[]).includes(d));
  const rolled = rng.pick(pool.length ? pool : STARTING_DISTRICTS);
  const district = opts.chosenDistrict ?? rolled;
  const skills = rollStartingSkills(district, rng.int(1, 0x7fffffff));
  const arena = drawArena(rng, { lastArenaId: opts.lastArenaId, victor: false });
  return { district, skills, arena };
}
