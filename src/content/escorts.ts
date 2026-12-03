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

export const DISTRICT_SQUARE: Record<number, { ground: string; building: string; accent: string; label: string }> = {
  10: { ground: "#9c8a62", building: "#8a6f52", accent: "#5f7a3a", label: "Livestock" },
  11: { ground: "#8f8a55", building: "#7d6e5a", accent: "#4f7d3c", label: "Agriculture" },
  12: { ground: "#6e6a66", building: "#5a5552", accent: "#2f2c2a", label: "Coal" },
};
