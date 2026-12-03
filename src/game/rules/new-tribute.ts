import { arenasForNewTribute } from "@/content/arenas";
import { STARTING_DISTRICTS } from "@/content/districts";
import { Rng } from "@/game/sim/rng";
import { rollStartingSkills } from "./starting-skills";

/** Rolls district, starting skills, and arena for a new tribute. Deterministic per seed; run server-side. */
export function rollNewTribute(seed: number, allowedDistricts: readonly number[]) {
  const rng = new Rng(seed);
  const pool = allowedDistricts.filter((d) => (STARTING_DISTRICTS as readonly number[]).includes(d));
  const district = rng.pick(pool.length ? pool : STARTING_DISTRICTS);
  const skills = rollStartingSkills(district, rng.int(1, 0x7fffffff));
  const arena = rng.pick(arenasForNewTribute());
  return { district, skills, arena };
}
