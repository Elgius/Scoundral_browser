CREATE TYPE "FeedbackType" AS ENUM ('BUG', 'FEEDBACK');

CREATE TABLE "Feedback" (
    "id" UUID PRIMARY KEY,
    "playerId" UUID NOT NULL REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "type" "FeedbackType" NOT NULL,
    "message" VARCHAR(200) NOT NULL CHECK (length(btrim("message")) > 0),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
