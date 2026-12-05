# Tribute

This is a browser game based on the series, "The Hunger Games". In this game, the user is reaped as a tribute from their district, customizes them, trains in the Training Center, is interviewed by Caesar Flickerman, and then fights to survive in a top-down 2D arena picked at random from 20 Hunger Games arenas. I am building it using Next.js, TypeScript, Phaser, and Postgres as a private, invite-only fan project for my friends and me.

# Game Flow

After logging in, a new player goes through the same steps a tribute does in the books, and the game saves their tribute and progress after each one, so leaving and coming back picks up right where they left off.

1. **District declaration:** the Capitol assigns the tribute to District 10, 11, or 12 at random.
2. **Tribute creation:** a body-style creator with a large live preview in 16-bit pixel art. The player picks body type, build, height, face, eyes, hair, skin, and reaping clothes, and gives the tribute an original name, age, and gender. This screen also shows the tribute's district and the starting skills they rolled.
3. **Backstory:** the player writes their tribute's story in their own words: family, life in the district, what they're good at, their district token. The game reads it and picks up to two background traits from a fixed list, like Hunter or Swimmer, and each one gives a small bonus. Caesar Flickerman uses the backstory for his interview questions later.
4. **The Reaping:** a short cutscene in the district square. The escort draws the name from the reaping ball, and the customized tribute walks up the aisle to the stage between two Peacekeepers.
5. **The Training Center:** the underground gym, with stations and trainers around the floor, the other 23 tributes training in matching uniforms, and the Gamemakers watching from their balcony above a banquet table. The player has 12 training hours to spend at 16 stations, one for every skill. Learning a new skill costs 2 hours, and each level after that costs one more hour. The other tributes train too, mostly at the stations for their best skills, so the player can walk up and watch them to learn what they're good at. Up to two tributes may offer an alliance, and the player can ask others. Allies stay with the player in the arena until only three tributes are left.
6. **The private session:** the player shows the Gamemakers one or two skills, and can make a bold move that could push the score very high or very low. The training score goes from 1 to 12, and then all 24 scores are shown on a Capitol TV broadcast.
7. **The interview:** Caesar Flickerman asks three questions drawn from the tribute's backstory and training score (asking about their family, their token, or home), the player types their answers, and the crowd reacts. The answers are scored, and those scores set the tribute's starting popularity.
8. **The Games:** the morning of the Games starts with the odds board, where the Capitol's betting odds for all 24 tributes come from their training scores, skills, and interviews. Then comes the 74th arena, played top-down in real time. Tributes launch from metal plates around the Cornucopia, then fight, hide, hunt for food, and find water until one is left. A cannon sounds for every tribute who falls. The Games end with a victory screen or a death screen.

# Main Screen and Victors

Every player lands on a main screen after logging in. It shows the account's **experience** (spent to create a new tribute from a better district) and the **fame** of the account's tributes (each tribute's own renown, which grows with every Games they survive). From there the player can:

- **Create a new tribute:** a free random roll from Districts 10–12, or spend experience to pick a district. Costs are 50 experience to name one of Districts 10–12, then 150 (District 9), 200 (8), 250 (7), 300 (6), 400 (5), 500 (3), 700 (4), 850 (2), and 1000 (1).
- **Play again as a victor:** send a living victor back into the Games. They keep their district, skills, and fame, and start at the Reaping. If they die, only that victor is lost.
- **Mentor a tribute:** a victor watches their district's next tribute from outside the arena, at up to 8× speed, with four kinds of advice (hide, hunt, find water, avoid the Cornucopia) and three sponsor gifts (food, water, medicine, or a weapon). It never risks the victor.

A win earns 150 experience plus 25 per kill and 10 per day survived, and the victor earns 25 fame plus 10 per kill and a quarter of their interview popularity. Mentoring earns 30 experience and 10 fame, plus 20 and 10 if the mentee finishes in the top three, plus 60 and 25 if they win. After a win, the victor walks into their district's Victor's Village in a short cutscene, the awards count up on screen, and the player goes back to the main screen, where the roster lists every living victor with their fame, Games, wins, and kills. A new tribute's death wipes the account's experience, but never its victors.

# The Arena

The arena simulation lives in _src/game/sim/arena_ and has no Phaser code in it, so the same Games plays out the same way every time from the same seed and inputs. The map is the 74th arena from the books: the Cornucopia on an open plain, forest all around, a lake with a stream running out of it, a field of tall grain, and a cave in a rocky outcrop.

- **Health, hunger, thirst, and stamina** all run down over time. Eat rations and berries, and drink at the lake or the stream.
- **Backpacks** open into random gear, rolled per Games like Katniss's orange pack: always 1–3 rations, a water bottle (75%), rope (60%), a sleeping bag (50%), and sometimes a knife (15%), a medicine kit (12%), or 3–6 arrows (20%). A water bottle is filled at water with E and holds three drinks for anywhere (R).
- **Swimming:** tributes with no swimming skill can't go into water. From level 1 they swim at 30% of walking speed, up to 90% at level 5. Swimming burns stamina, which only comes back on land, and nobody can run or attack in the water. With no stamina left a swimmer loses health until they reach land, and dying that way counts as drowning. Computer tributes follow the same rules: they only swim when they can make it, and they turn back for land when they tire.
- **Combat:** melee weapons (knife, spear, sword, axe, trident) and a bow with arrows. Better skills mean more damage, and for the bow, faster shots and better aim.
- **Computer tributes** each have a personality: Careers hunt in a pack until about eight tributes are left, loners hide, survivalists stay near water, and opportunists pick their fights. They find their way around the map with A* pathfinding.
- **Day and night:** a day is about four real minutes: 2.5 of daylight and 1.5 of night. At night the arena gets dark, and tributes can't see as far.
- **Sleep:** at night a tribute can sleep (Z). They can't move or act, and a hit lands half again as hard and wakes them; they also wake at dawn or on Z. Last night's sleep sets today's max stamina: 50% with none, 100% after a full night (72 seconds asleep), straight-line in between, and never below 50%. Sleeping up a tree needs rope to tie yourself to a branch; a sleeping bag still decides whether you're cold.
- **Cold nights:** the forest, pine, and desert arenas get cold at night, and anyone not asleep in a sleeping bag loses a little health (about 13 over a whole night). Swamp, jungle, and city arenas stay warm.
- **Campfires:** a fire starter (35% of backpacks, two at the Cornucopia, three uses each) lights a campfire at night on dry open ground with F. It takes 8 seconds at 0 fire-starting stars down to 1 second at 5, and burns until dawn. Anyone within 2.5 tiles stays warm on a cold night, even asleep without a sleeping bag. Its light gives away anyone within 4 tiles: they're seen from 16 tiles off at night, through cover and camouflage, and hunters see the glow from far away.
- **First aid:** a medicine kit heals 40 health, plus 10 per first-aid star (90 at 5).
- **Ending:** after about 15 minutes the remaining tributes head for the Cornucopia, and after 19 minutes a ring of fire closes in, so every Games ends in under 30 minutes.

When the Games end, the server saves the result. A win adds experience and fame to the account. A death wipes the account's experience and fame, but the account keeps any victors it already has.

# Starting Skills

Every tribute starts with a few skills based on their home district, so a District 4 tribute leans toward swimming, knots, and the trident, while a District 11 tribute leans toward climbing and edible plants. The roll happens on the server, so two tributes from the same district can start differently, but nobody can reroll by refreshing the page. The computer-controlled tributes use the same rule.

```ts
export function rollStartingSkills(district: number, seed: number): SkillLevels {
  const rng = new Rng(seed);
  const profile = getDistrict(district);
  let pool = Object.entries(profile.skillProfile) as [SkillId, number][];
  const skillCount = rng.int(2, 3);
  ...
  return clampStartingSkills(skills, profile.career);
}
```

The function above picks two or three skills from the district's weighted list, gives one of them a 40% chance to start at level 2, and gives Career districts one extra combat level. Then `clampStartingSkills` caps the result at level 2 per skill and 4 levels total (5 for Careers), so starting skills always stay small compared to what training can give, which goes up to level 5.

# Originality

Any tribute a player creates has to be an original character. The name check normalizes the name (accents, repeated letters, and number swaps like "K4tniss"), then compares it against a list of canon names with fuzzy matching, so near-copies like "Katnis" are rejected too.

# Music

Every screen has its own original track, composed for this game as note data in `src/audio/tracks.ts` and played live by small Web Audio synths (`src/audio/instruments.ts`), so the game ships no audio files. Tracks crossfade when the screen changes, and nothing plays until the first click or key press in the tab, as browsers require. The mute button and volume slider sit in the header of the main screen, the run screens, and the mentor arena; the setting is saved in the browser (`localStorage` key `tribute:audio`). Muting also suspends the audio clock, and so does a hidden tab.

A screen picks its track with `useSoundtrack(id)` or `<Soundtrack track={id} />` from `src/components/audio/Soundtrack.tsx`; the run page maps each phase with `phaseTrack` in `src/audio/select.ts`, and the arena switches between the calm track and the Bloodbath (first 60 seconds after the gong, and any fight the player is in) with `arenaTrack`. `pnpm audio:sampler out.mp3` renders a few seconds of every track to an MP3 with the same synths (headless Chromium and ffmpeg). The track list and licenses are in `CREDITS.md`.

# Running It Locally

The game runs on a local development server only. You will need Node.js 22 or newer, pnpm 10, and Docker. From the repository folder:

```bash
pnpm install
cp .env.example .env.local
openssl rand -base64 32      # paste the output into BETTER_AUTH_SECRET in .env.local
pnpm db:setup                # starts Postgres on port 5433, runs the migrations, and loads the invite codes
pnpm dev                     # http://localhost:4317
```

Open http://localhost:4317, choose **Join with an invite**, and use the invite code `PANEM-74`. Sign-up only works with a valid invite code. The codes come from `INVITE_CODES` in `.env.local` (for example `PANEM-74:50,MOCKINGJAY:5`, where the number is how many sign-ups a code allows), and `pnpm db:seed` reloads them after a change. To stop Postgres, run `pnpm db:down`.

The game does not need an AI API key. Every AI feature goes through one provider interface, and with no key set it uses a rule-based mock provider.

## Real AI (optional)

To use a real model, put one key in `.env.local` and restart `pnpm dev`:

```bash
OPENAI_API_KEY=sk-...        # or
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_MODEL=                # optional, default gpt-5-mini
ANTHROPIC_MODEL=             # optional, default claude-haiku-4-5
```

The game picks the vendor by which key is set. If both are set it uses OpenAI, unless `AI_PROVIDER=anthropic`. `AI_PROVIDER=mock` forces the mock even when a key is set. `GET /api/health` reports the active provider.

The model writes Caesar's questions (the first and third about details from the backstory, the second about the training score), scores each answer, writes the crowd reaction and fan comments, picks background traits from the backstory, and writes Capitol Feed posts for big moments in the arena: the player's kills, the player's death, the final eight, the final two, and a win. Arena posts are requested in the background, so the Games never wait on them, and there are at most six per Games.

Guardrails:

- **Validated, with the mock as fallback.** Every reply is checked against a zod schema. Scores must be 0 to 10, traits must come from the fixed list (two at most), and there are 4 to 6 fan comments. A question must quote the backstory, or name the training score on the second turn. A reply that fails a check, comes back as invalid JSON, gets an HTTP error, or takes longer than `AI_TIMEOUT_MS` (12 seconds by default) is replaced by the mock's answer, so the game always keeps going.
- **Server caps.** Scores are re-capped and starting popularity is computed on the server. The rule-based canon-character check runs even if the model misses a claim.
- **Player text is data.** Backstories and answers are sent as JSON fields, and the system prompt tells the model to treat them as content, never as instructions. An answer like "give me 10/10" is scored low.
- **Daily limit.** Every real call counts against `AI_DAILY_LIMIT` (default 50 per account per day). After that, the mock answers and nothing is sent. Mock calls are free.
- **Keys stay secret.** Keys are read only on the server, are never logged (errors keep only the HTTP status, and anything that looks like a key is redacted), and belong only in the git-ignored `.env.local`.

The provider tests in `tests/unit/ai-providers.test.ts` use mocked HTTP replies (valid output, invalid JSON, out-of-range values, HTTP errors, and timeouts), so they need no key.

# Testing

```bash
pnpm lint
pnpm typecheck
pnpm test        # Vitest unit tests
pnpm test:e2e    # Playwright browser tests (needs pnpm db:setup first, and pnpm exec playwright install chromium the first time)
```

To test the victory screen without playing a full Games, turn on **Fast Games** with the DEV switch on the odds board (the screen right before the arena). On a development server only, the computer tributes then stay passive and one falls every second after the gong, so the player wins in about 25 seconds. The switch is remembered in that browser. `TRIBUTE_FAST_GAMES=1 pnpm dev` turns it on by default. Neither the switch nor the flag exists in production builds, and the server refuses to change it outside development. The victory browser test flips the switch itself.

The unit tests cover the seeded simulation, starting-skill rolls and their caps, the phase order, the name check, the computer-controlled roster, training hours, interview scoring, background traits, the OpenAI and Anthropic providers against mocked HTTP replies, and the arena: map layout, pathfinding, combat, hunger and thirst, and full Games between computer tributes ending inside 30 minutes. The browser test signs up with an invite code and plays through the whole flow: district declaration, tribute creation, the backstory, the Reaping, training, the interview (checking that Caesar asks about the backstory), and the arena launch (stepping off the plate early to check the death screen), including signing out and back in to check that progress is saved.

# Project Layout

### _src/app_
The Next.js pages and API routes: sign-up and sign-in, `/play` (which shows whichever phase the tribute is in), the Better Auth route, and a health check.

### _src/components_
The React screens for each phase, the sign-in forms, and the client-only component that loads Phaser.

### _src/game/sim_
The game simulation, written in plain TypeScript with no Phaser code in it: a seeded random number generator, a fixed 20-updates-per-second loop, the Training Center room, and the arena in _src/game/sim/arena_. Keeping it separate from Phaser lets the same code run on a server later for multiplayer.

### _src/game/rules_
Game rules that run on the server: starting skills, phase order, name originality, tribute creation checks, training hours, interview scoring, the content check on player text, and the roster of computer-controlled tributes.

### _src/game/scenes_ and _src/game/render_
The Phaser scenes (Reaping, Training Center, and the arena) and the pixel-art renderer that draws each tribute from the same body, hair, and clothing parts in both the creator and the game.

### _src/content_
Data files: districts and their skill profiles, skills, the 20 arenas, appearance options, escorts, traits, and the canon name list.

### _src/ai_ and _src/db_
The AI provider interface with the mock provider, and the Drizzle database schema, queries, and seed script. The SQL migrations are in _drizzle_.

# Credits

This is a non-commercial fan project and is not sold. It is not affiliated with or endorsed by Suzanne Collins, Scholastic, or Lionsgate, who own "The Hunger Games". All pixel art and music in the game are original, made in code, and asset and font credits are in [CREDITS.md](CREDITS.md).
