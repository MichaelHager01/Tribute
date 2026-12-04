export type Escort = { name: string; coat: string; hair: string; skin: string };

/** District escorts for the Reaping (plan 6.6: era-aware, original where the books are silent). */
export function escortFor(district: number, gamesNumber: number): Escort {
  if (district === 12 && gamesNumber >= 65) {
    return { name: "Effie Trinket", coat: "#e05a9c", hair: "#f28cc4", skin: "#f3d6c6" };
  }
  const originals: Record<number, Escort> = {
    10: { name: "Livia Cardew", coat: "#3fa7a0", hair: "#e9e2a8", skin: "#f0d2bd" },
    11: { name: "Octavian Plume", coat: "#9a57c9", hair: "#7ad0e6", skin: "#e8c3a6" },
    12: { name: "Seraphina Vell", coat: "#d98b2b", hair: "#b8e05a", skin: "#f1d4c0" },
  };
  return originals[district] ?? { name: "Cassius Lark", coat: "#4a7fd6", hair: "#f2f2f2", skin: "#efcfb8" };
}

export type Mentor = {
  name: string;
  coat: string;
  hair: string;
  skin: string;
  hairStyle: "short" | "messy" | "buzz" | "bun" | "long";
  bodyType: "a" | "b";
  /** What they tell the tribute on the train. */
  advice: string;
};

/** The district's mentor on the Capitol train. Haymitch is District 12's only living victor after the 50th Games. */
export function mentorFor(district: number, gamesNumber: number): Mentor {
  if (district === 12 && gamesNumber > 50) {
    return {
      name: "Haymitch Abernathy",
      coat: "#5b4a3a",
      hair: "#6b4f2e",
      skin: "#e6c3a2",
      hairStyle: "messy",
      bodyType: "a",
      advice: "Advice? Find water. Stay off the Cornucopia. And try not to look scared on camera.",
    };
  }
  const originals: Record<number, Mentor> = {
    10: { name: "Corwin Tate", coat: "#7a5a3a", hair: "#c9c2b8", skin: "#c99a74", hairStyle: "short", bodyType: "a", advice: "You've herded stubborn animals. Tributes are no different. Keep your distance and keep moving." },
    11: { name: "Maren Oakes", coat: "#556b3a", hair: "#2b2622", skin: "#8a5a3c", hairStyle: "bun", bodyType: "b", advice: "Find the plants you know. The Capitol forgets that we feed them, and the arena will too." },
    12: { name: "Agnes Thorne", coat: "#3a3a44", hair: "#9a9a9a", skin: "#ead0b8", hairStyle: "bun", bodyType: "b", advice: "Don't fight at the Cornucopia. Run, find water, and let the others thin each other out." },
  };
  return (
    originals[district] ?? {
      name: "Garrick Vale",
      coat: "#2f4a6b",
      hair: "#d8d0c0",
      skin: "#e0b896",
      hairStyle: "short",
      bodyType: "a",
      advice: "Every victor I know won by staying alive one more hour. Start with water.",
    }
  );
}

export const DISTRICT_SQUARE: Record<number, { ground: string; building: string; accent: string; label: string }> = {
  10: { ground: "#9c8a62", building: "#8a6f52", accent: "#5f7a3a", label: "Livestock" },
  11: { ground: "#8f8a55", building: "#7d6e5a", accent: "#4f7d3c", label: "Agriculture" },
  12: { ground: "#6e6a66", building: "#5a5552", accent: "#2f2c2a", label: "Coal" },
};
