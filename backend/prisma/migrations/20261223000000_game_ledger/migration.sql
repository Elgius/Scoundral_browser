BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('ACTIVE', 'WON', 'LOST', 'ABANDONED', 'EXPIRED');

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Game" (
    "id" UUID NOT NULL,
    "roomId" TEXT NOT NULL,
    "playerId" UUID NOT NULL,
    "playingDeck" TEXT NOT NULL DEFAULT 'original',
    "rulesVersion" TEXT NOT NULL,
    "initialDeck" JSONB NOT NULL,
    "currentState" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" "GameStatus" NOT NULL DEFAULT 'ACTIVE',
    "score" INTEGER,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActionAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL DEFAULT (now() + '336 hours'::interval),
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameEvent" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "actionId" UUID NOT NULL,
    "roomNumber" INTEGER,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_roomId_key" ON "Game"("roomId");

-- CreateIndex
CREATE INDEX "Game_playerId_status_expiresAt_idx" ON "Game"("playerId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "Game_status_expiresAt_idx" ON "Game"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "GameEvent_gameId_actionId_idx" ON "GameEvent"("gameId", "actionId");

-- CreateIndex
CREATE UNIQUE INDEX "GameEvent_gameId_sequence_key" ON "GameEvent"("gameId", "sequence");

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Game" ADD CONSTRAINT "game_deck" CHECK (
  btrim("playingDeck") <> '' AND jsonb_typeof("initialDeck") = 'array'
  AND ("playingDeck" <> 'original' OR jsonb_array_length("initialDeck") = 44)
), ADD CONSTRAINT "game_lifetime" CHECK (
  "expiresAt" = "startedAt" + interval '336 hours'
  AND ("status" = 'ACTIVE') = ("endedAt" IS NULL)
  AND ("endedAt" IS NULL OR "endedAt" BETWEEN "startedAt" AND "expiresAt")
  AND ("status" <> 'EXPIRED' OR "endedAt" = "expiresAt")
);

CREATE FUNCTION guard_game() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."expiresAt" := NEW."startedAt" + interval '336 hours';
  ELSIF OLD.status <> 'ACTIVE' OR OLD."expiresAt" <= statement_timestamp()
    OR NEW."startedAt" <> OLD."startedAt" OR NEW."playingDeck" <> OLD."playingDeck"
    OR NEW."initialDeck" <> OLD."initialDeck" OR NEW."rulesVersion" <> OLD."rulesVersion" THEN
    RAISE EXCEPTION 'Game is closed or immutable setup was changed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER game_guard BEFORE INSERT OR UPDATE ON "Game"
FOR EACH ROW EXECUTE FUNCTION guard_game();

CREATE FUNCTION guard_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Game ledger is append-only';
  END IF;
  PERFORM 1 FROM "Game" WHERE id = NEW."gameId"
    AND status = 'ACTIVE' AND "expiresAt" > statement_timestamp() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Game is missing or closed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER event_guard BEFORE INSERT OR UPDATE OR DELETE ON "GameEvent"
FOR EACH ROW EXECUTE FUNCTION guard_event();

-- Derive expiration even when no requests arrive at the deadline.
CREATE VIEW "GameLedger" AS
SELECT e.*, g."roomId", g."playingDeck", g."startedAt", g."expiresAt",
  CASE WHEN g.status = 'ACTIVE' AND g."expiresAt" <= statement_timestamp()
    THEN 'EXPIRED'::"GameStatus" ELSE g.status END AS status,
  COALESCE(g."endedAt", CASE WHEN g."expiresAt" <= statement_timestamp()
    THEN g."expiresAt" END) AS "endedAt"
FROM "GameEvent" e JOIN "Game" g ON g.id = e."gameId";

COMMIT;
