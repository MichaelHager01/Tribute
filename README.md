# Tribute

A private, non-commercial Hunger Games fan game for the owner and invited friends. Next.js (App Router) for
menus and accounts, Phaser 3 for the top-down arena, Postgres via Drizzle, and Better Auth with invite-only
sign-up.

This is **Milestone 1 (project setup)**: login with invite codes, a placeholder Phaser arena driven by a pure,
seeded simulation, the full first-version database schema, and a mock AI provider. The game needs no AI API key.

## Prerequisites

- Node.js 22 or newer
- pnpm 10 (`corepack enable` gives you the version pinned in `package.json`)
- Docker with Docker Compose (for local Postgres)

## Local setup

Run these from the repository root:

```bash
# 1. Install dependencies
pnpm install

# 2. Create your local env file, then put a random secret in BETTER_AUTH_SECRET
cp .env.example .env.local
openssl rand -base64 32   # paste the output into BETTER_AUTH_SECRET in .env.local

# 3. Start Postgres (host port 5433), apply migrations, and load the invite codes from INVITE_CODES
pnpm db:setup             # same as: pnpm db:up && pnpm db:migrate && pnpm db:seed

# 4. Start the dev server
pnpm dev
```

Open <http://localhost:4317>, choose **Join with an invite**, and use the invite code `PANEM-74` (the default in
`.env.example`, good for 50 sign-ups). After signing up you land on `/play`, which shows the Phaser canvas. Move
the gold tribute with WASD or the arrow keys.

To stop Postgres: `pnpm db:down` (data is kept in the `tribute-db-data` Docker volume).

## Invite codes

Sign-up only works with a valid invite code. Codes live in the `invite_codes` table and are loaded from
`INVITE_CODES` in `.env.local`:

```bash
INVITE_CODES=PANEM-74:50,MOCKINGJAY:5,ONE-OFF
```

Each entry is `CODE` or `CODE:N`, where `N` is how many sign-ups the code allows (default 1). Codes are
case-insensitive. Re-run `pnpm db:seed` after changing them; it adds new codes and updates limits without
resetting usage counts.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on <http://localhost:4317> |
| `pnpm build` / `pnpm start` | Production build, then serve it on port 4317 |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript, no emit |
| `pnpm test` | Vitest unit tests (`tests/unit`) |
| `pnpm test:e2e` | Playwright smoke tests (`tests/e2e`); needs Postgres up and seeded (`pnpm db:setup`). Starts `pnpm dev` if it isn't already running |
| `pnpm db:up` / `pnpm db:down` | Start or stop the Postgres container |
| `pnpm db:generate` | Generate a new SQL migration from `src/db/schema` |
| `pnpm db:migrate` | Apply migrations in `drizzle/` |
| `pnpm db:seed` | Load invite codes from `INVITE_CODES` |
| `pnpm db:studio` | Drizzle Studio for browsing the database |

First-time Playwright users also need the browser: `pnpm exec playwright install chromium`.

## Project layout

```
src/
  app/            Next.js pages and API routes (auth, health; AI and save routes come later)
  components/     React UI built on shadcn/ui (ui/), auth forms, and the client-only Phaser host
  game/
    sim/          Pure TypeScript simulation: seeded RNG, 20 Hz fixed-step loop, step function. No Phaser
    scenes/       Phaser scenes (placeholder arena for now)
    render/       Palette and drawing helpers
    arenas/       Arena definition types (definitions and generator in later milestones)
  content/        Static data: districts, background traits, canon-name blocklist
  ai/             AI provider interface, zod schemas, mock provider, schema-checked fallback
  db/             Drizzle schema, client, and seed script
  lib/            Auth (Better Auth), session helper, invite codes
drizzle/          Generated SQL migrations
public/assets/    Sprites, tilesets, audio (empty for now)
tests/            unit/ (Vitest) and e2e/ (Playwright)
```

Game logic must stay in `src/game/sim` with no Phaser or browser imports, so the same code can run on a
multiplayer server later. Phaser only draws the state and collects input.

## AI

All AI features go through the `AIProvider` interface in `src/ai`. With no API key (the default,
`AI_PROVIDER=mock`), the rule-based mock provider is used. Any provider's output is validated with zod and falls
back to the mock if invalid. Real OpenAI and Anthropic providers arrive in Milestone 4; setting a key before then
still uses the mock.

## Licensing

Fan project, not sold. The Hunger Games is the property of Suzanne Collins, Scholastic, and Lionsgate. Asset
attributions are in [CREDITS.md](CREDITS.md).
