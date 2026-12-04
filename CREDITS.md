# Credits

Tribute is a private, non-commercial fan project. *The Hunger Games* and its characters, districts, and setting
belong to Suzanne Collins, Scholastic, and Lionsgate. No film images, film music, or traced logos are used.

## Art and audio assets

Every asset added to `public/assets/` must be listed here with its author, source, and license. Liberated Pixel
Cup (LPC) assets are CC-BY-SA 3.0 or GPL 3.0 and require attribution.

| Asset | Author(s) | Source | License |
|---|---|---|---|
| Tribute, crowd, escort, Peacekeeper, trainer, and Gamemaker sprites; District square and Training Center scenes | Original, drawn procedurally in `src/game/render` and `src/game/scenes` | This repository | Same as this project |

No third-party art or audio files are used yet.

## Music

The soundtrack is original music composed for Tribute, written as notes in `src/audio/tracks.ts` and synthesized
at runtime with the Web Audio API (`src/audio/instruments.ts`). It uses no samples, recordings, or third-party
music, and none of the films' score; the melodies are original and only the moods are inspired by the films.

| Track | Where it plays | Source | License |
|---|---|---|---|
| Panem | Main screen | Original, procedurally synthesized (`src/audio/tracks.ts`) | Same as this project |
| Tribute Papers | District declaration, tribute creation, backstory | Original, procedurally synthesized | Same as this project |
| Reaping Day | The Reaping | Original, procedurally synthesized | Same as this project |
| Capitol Express | The train to the Capitol | Original, procedurally synthesized | Same as this project |
| Training Center | The Training Center and the private session | Original, procedurally synthesized | Same as this project |
| Capitol Fanfare | The interview | Original, procedurally synthesized | Same as this project |
| The Arena | The odds board and the arena between fights | Original, procedurally synthesized | Same as this project |
| Bloodbath | The first minute after the gong, and combat | Original, procedurally synthesized | Same as this project |
| Victor's Village | Winning, the homecoming, and the Victor's Village | Original, procedurally synthesized | Same as this project |
| Fallen | Death in the arena | Original, procedurally synthesized | Same as this project |

The arena cannon is also synthesized in code (`src/components/play/ArenaGame.tsx`).

## Software

Built with Next.js, React, Phaser 3, Tailwind CSS, shadcn/ui (Base UI), Better Auth, Drizzle ORM, PostgreSQL,
zod, Vitest, and Playwright, each under its own open-source license (see `node_modules/<package>/LICENSE`).
Fonts: Geist and Geist Mono by Vercel, and Press Start 2P by CodeMan38 (all SIL Open Font License 1.1).
