import { CANON_NAMES } from "@/content/canon-names";

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/(.)\1+/g, "$1")
    .replace(/[^a-z ]/g, "")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

function tooClose(word: string, canon: string): boolean {
  if (word === canon) return true;
  if (canon.length < 4) return false;
  const allowed = canon.length >= 7 ? 2 : 1;
  return levenshtein(word, canon) <= allowed;
}

/** Returns the canon name a player name copies or nearly copies, or null if it is original. */
export function findCanonNameMatch(name: string): string | null {
  const normalized = normalizeName(name);
  if (!normalized) return null;
  const words = normalized.split(/\s+/);
  const joined = words.join("");
  for (const canon of CANON_NAMES) {
    const canonNorm = normalizeName(canon);
    const canonJoined = canonNorm.replace(/\s+/g, "");
    if (tooClose(joined, canonJoined)) return canon;
    if (canonNorm.includes(" ")) {
      if (normalized.includes(canonNorm)) return canon;
      continue;
    }
    if (words.some((w) => tooClose(w, canonJoined))) return canon;
  }
  return null;
}

export const NAME_RULES = { minLength: 2, maxLength: 24 } as const;

export function validateTributeName(name: string): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed.length < NAME_RULES.minLength || trimmed.length > NAME_RULES.maxLength) {
    return { ok: false, error: `Names must be ${NAME_RULES.minLength}–${NAME_RULES.maxLength} characters.` };
  }
  if (!/^[\p{L}][\p{L}' -]*$/u.test(trimmed)) {
    return { ok: false, error: "Use letters, spaces, apostrophes, and hyphens only." };
  }
  const match = findCanonNameMatch(trimmed);
  if (match) {
    return { ok: false, error: `"${trimmed}" is too close to ${match}. Your tribute must be an original character.` };
  }
  return { ok: true, name: trimmed };
}
