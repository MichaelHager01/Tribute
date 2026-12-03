import { z } from "zod";
import { appearanceSchema, GENDERS } from "@/content/appearance";
import { validateTributeName } from "./names";

export const creationInputSchema = z.object({
  name: z.string(),
  age: z.coerce.number().int().min(12).max(18),
  gender: z.enum(GENDERS),
  appearance: appearanceSchema,
});

export type CreationInput = z.infer<typeof creationInputSchema>;

/** Validates everything the tribute creator submits. Runs on the server. */
export function validateCreation(raw: unknown): { ok: true; value: CreationInput } | { ok: false; error: string } {
  const parsed = creationInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.path[0] === "age" ? "Tributes are 12 to 18 years old." : "Some choices were not valid." };
  }
  const name = validateTributeName(parsed.data.name);
  if (!name.ok) return name;
  return { ok: true, value: { ...parsed.data, name: name.name } };
}
