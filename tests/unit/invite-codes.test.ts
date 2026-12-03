import { describe, expect, it } from "vitest";
import { parseInviteCodes } from "@/lib/invite-codes";

describe("parseInviteCodes", () => {
  it("parses codes with optional use limits", () => {
    expect(parseInviteCodes(" panem-74:50, mockingjay ,")).toEqual([
      { code: "PANEM-74", maxUses: 50 },
      { code: "MOCKINGJAY", maxUses: 1 },
    ]);
  });

  it("returns nothing for an empty value", () => {
    expect(parseInviteCodes(undefined)).toEqual([]);
    expect(parseInviteCodes("")).toEqual([]);
  });

  it("rejects bad limits", () => {
    expect(() => parseInviteCodes("CODE:0")).toThrow();
    expect(() => parseInviteCodes("CODE:abc")).toThrow();
  });
});
