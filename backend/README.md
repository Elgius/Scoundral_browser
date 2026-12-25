# Scoudral Reworked backend

Run `bun install` from the repository root. Run the remaining commands from `backend/`.

| Environment variable | Value |
| --- | --- |
| `NEON_DB` | Pooled Neon PostgreSQL URL in local `.dev.vars` or a deployed Worker secret |

Use `.dev.vars.example` as a template. Prisma CLI reads the same variable and
removes the Neon pooler suffix for migrations. Keep credentials out of Git.

- `bun run db:generate` regenerates the Worker client after schema changes.
- `bun run db:deploy` applies committed migrations to the configured database.
- `bun run typecheck` generates Cloudflare bindings and checks TypeScript.
- `bun run build` builds the Worker. Use `bun run dev` for local development.

## Deploy the game

From the repository root, run `bun run deploy --dry-run` to build the frontend
and check the combined Worker package without publishing it. Run `bun run deploy`
to publish the same way with Cloudflare authentication. Both commands rebuild
`Frontend/dist` before the Worker build. The `scoundral` Worker serves the React
app and sends `/api` and `/api/*` to Hono on the same origin.

For beta, set the Worker's `NEON_DB` secret to the existing pooled Neon URL.
Local `.dev.vars` is for development. For the first deploy, you can pass
`--secrets-file /path/to/private.env` with a file outside the repo containing
only `NEON_DB`. Deployment does not run migrations.

## Ledger contract

Create one client per request with `createDb(c.env)` and call `$disconnect()`
in a finally block. Create the game and its first event in one transaction.
The original series requires 44 entries in the private initial deck.
Card identity and rule validation belong to the game engine.

For a move, lock the game row, check ownership and version, and append its events
in sequence order before updating the snapshot in the same transaction. Events
from one move share an action ID. Set status and endedAt together when closing
a run. Closed games reject new events, so append the final event first.

Read `db.gameLedger` ordered by sequence for a game's history. This view joins
events to the series and game timestamps. Active runs expire exactly 336 hours
after start. The view reports EXPIRED and uses the deadline as endedAt without
a scheduled job. The underlying Game row can still say ACTIVE. Filter live games
by both ACTIVE and expiresAt greater than the current time. Database triggers
block late writes. Expiration preserves the history.

The migration contains SQL checks, triggers and a view. Preserve these in future
migrations. Run `tests/ledger.sql` using psql with ON_ERROR_STOP enabled on a
migrated database. The test rolls back all fixtures.

## Guest game API

Serve the frontend and `/api` on the same origin (or proxy `/api` there).
The HTTP-only guest cookie lasts 90 days since last use. Only its SHA-256
digest is stored. Clearing it loses access to the guest's games. The game
deadline is independent of session renewal.

| Request | Result |
| --- | --- |
| POST /api/session | Establish or renew the guest cookie, 204. Optional before Play. |
| POST /api/games | Create the guest if needed. Return 201 for a new run or 200 for the existing live run. |
| GET /api/games/active | Return the guest's live game or `{"game":null}`. |
| GET /api/games/:roomId | Return the owner's game, including closed runs. Missing or foreign rooms return 404. |

Send an empty body or `{"playingDeck":"original"}` for the original deck.
Send `{"playingDeck":"green"}` for the Green Series. Poison ticks after turn-consuming actions,
including escapes, starting on the action after injury. The strongest dose
persists until cured. Health and antidote use each reset on entering a room.
To deliberately abandon the live run and start another, send `{"replaceRoomId":"<current ID>"}`.
A stale ID returns 409 and a missing session returns 401. Establish the guest
session before enabling concurrent requests from a new browser.

Game responses wrap the snapshot in `game`. Use `game.path` for navigation
and `game.roomId` for API calls. The state exposes suit/value IDs for card art,
`remainingCards` as a count and `limit: null` for an unrestricted weapon.
Active runs include an `upcoming` preview bounded by the maximum number of
draws before the next shop, including escapes. The preview can include all
remaining cards late in a run. `nextStock` previews the next shop. The server
replays submitted moves against its own deck and stock.

Run `bun run test:api` with local Neon credentials to run the isolated Worker
integration tests. They roll back all database fixtures.

## Gameplay

Send JSON to `POST /api/games/:roomId/actions` using the guest cookie. Generate
a fresh UUID per checkpoint and use the latest confirmed game version. Send
one to forty ordered moves. The server validates all moves before writing any
events and advances the version once per checkpoint. A batch may span rooms. A shop opening, JOKER activation or
game-ending move must come last. Each move retains its own ledger ID.

```json
{"actionId":"c88a1070-270e-410f-aa38-401350aff105","version":0,"moves":[{"type":"EQUIP","cardId":"diamonds-7"},{"type":"STRIKE","cardId":"clubs-9"}]}
```

The legacy single-move format also works.

```json
{"actionId":"c88a1070-270e-410f-aa38-401350aff105","version":0,"type":"EQUIP","cardId":"diamonds-7"}
```

| Type | Additional fields | Effect |
| --- | --- | --- |
| STRIKE, PUNCH | cardId | Fight a visible monster with a weapon or bare hands |
| EQUIP | cardId | Equip a diamond from the room or bag |
| DRINK | cardId | Drink one health potion per room and, in Green Series, one antidote while poisoned. Room, bag and shop share these limits. |
| STORE | cardId | Move a visible heart into the bag |
| FLEE | none | Spend an escape and deal a new room |
| JOKER | effect, targets | Activate a shop or bag special for zero actions. Send only room card IDs. The server validates and resolves the effect. |
| REAP | cardId | Remove one room card for free. Uses the shop Reaper and closes the shop, or consumes one stored Reaper outside the shop. |
| PURCHASE | cardId, mode | Use an ID from state.offers. STORE keeps the item in the bag. USE immediately equips or drinks it and closes the shop |
| CLOSE_SHOP | none | Leave the shop |
| ABANDON | none | End the run at any point |

JOKER takes an empty targets array for TIME_THIEF, BLACKSMITH and ORACLE, one card for TRICKSTER or REAP, one monster for IMPOSTOR and two distinct monsters for MIRROR_MAGE. The active shop charges the listed price and closes on success. Outside the shop the move consumes one matching stored item. Oracle returns up to four cards in `state.reveal` until the next move. Time Thief sets `state.extraAction` until the room changes.

Only PURCHASE, JOKER, REAP, CLOSE_SHOP and ABANDON are available during a shop visit.
The server persists offers when the shop opens after 10 actions, then after waits of 15, 20 and so on. Storing
a purchase and closing the shop cost no turns. The server computes all costs and damage. When the game ends, the finish_run_v1 trigger computes Game.score and
Game.summary from the ledger and final state in the same transaction.
Both fields are null until a win or loss. The owner receives both on game
reads, final actions and retries.

Scoring version 1 awards 10 points per defeated rank. A win adds 500 points,
10 per remaining HP and 25 per unused escape. Gold spending has no effect.
Damage counts actual HP lost. A lethal attack identifies the killer without
crediting a kill. Escaped rooms are excluded and a win includes the final room.

Success returns `{ game, replayed }`. Replace local state with the returned
game. Retry a lost response with the identical request. A retry returns the
latest state with replayed set to true, even if the run has since ended.

- 400 indicates malformed input or extra fields.
- 404 covers unknown games and missing or incorrect guest sessions.
- 409 indicates a stale version, closed game, reused ID or unsupported rules.
  A stale or closed response includes the latest game.
- 422 indicates an illegal move. The error field explains why.

Run `bun run test:actions` for offline rules tests and `bun run test:api` for
the transaction and route checks. The Worker imports the pure combat and
economy modules from Frontend/src/cards, so build from the full workspace.

## Traffic limits and recovery

The Worker checks the following Cloudflare rate limit bindings before opening
a database transaction. Limits are approximate per Cloudflare location. Keep
their numeric namespaces distinct from other Workers in the same account.

| Budget | Requests per minute | Key |
| --- | ---: | --- |
| All API traffic | 300 | IP |
| Session endpoint and anonymous allocations | 10 | IP |
| Game and tutorial starts | 30 | IP |
| Game and tutorial starts | 10 | Guest |
| State reads | 60 | Guest or anonymous IP |
| Actions | 120 | Guest or anonymous IP |

Guest keys use a digest of the session cookie. An expired or forged token must
also pass the allocation check before creating a player. Game creation has a
separate three-second cooldown under the player lock in PostgreSQL. A request
to resume the current game skips this cooldown. HTTP 429 includes Retry-After
in seconds. Edge limits use a conservative full minute, and the creation
cooldown reports its remaining seconds.

Normal runs keep moves in memory between checkpoints. Opening a shop saves
in the background. Activating a JOKER, finishing the run, returning to the menu or entering the
tutorial waits for confirmation. Refreshing restores the server checkpoint
and discards unsaved moves. Network retries reuse the original checkpoint ID.
The browser still honors the retry deadline in sessionStorage. Practice
uses its own room checkpoints and recovery.
