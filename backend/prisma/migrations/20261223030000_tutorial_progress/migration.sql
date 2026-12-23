CREATE TABLE "TutorialProgress" (
    "playerId" UUID PRIMARY KEY REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "lessonVersion" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "currentState" JSONB NOT NULL,
    "lastActionId" UUID,
    "completedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
