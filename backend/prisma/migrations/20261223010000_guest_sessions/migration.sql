BEGIN;
ALTER TABLE "Player" ADD COLUMN "sessionHash" CHAR(64);
CREATE UNIQUE INDEX "Player_sessionHash_key" ON "Player"("sessionHash");
COMMIT;
