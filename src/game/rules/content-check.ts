/** Short content check on player text before it is saved or sent to an AI provider (plan section 7). */
const BLOCKED = [/\bf+u+c+k/i, /\bc+u+n+t/i, /\bn+i+g+g/i, /\bf+a+g+g?o+t/i, /\br+a+p+e/i, /\bk+i+l+l\s+yourself\b/i];
const LINK = /(https?:\/\/|www\.)\S+/i;

export function cleanPlayerText(raw: string, maxLength: number): { ok: true; text: string } | { ok: false; error: string } {
  const text = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").trim();
  if (!text) return { ok: false, error: "Write something first." };
  if (text.length > maxLength) return { ok: false, error: `Keep it under ${maxLength} characters.` };
  if (LINK.test(text)) return { ok: false, error: "Links aren't allowed." };
  if (BLOCKED.some((re) => re.test(text))) return { ok: false, error: "Keep it PG-13, like the films." };
  return { ok: true, text };
}

export const BACKSTORY_MAX = 1000;
export const ANSWER_MAX = 280;
