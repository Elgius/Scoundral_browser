BEGIN;

ALTER TABLE "Game" ADD COLUMN "summary" JSONB;

-- Final events are written before the snapshot, in the same transaction.
CREATE FUNCTION finish_run_v1() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  stats record;
  won boolean := NEW.status = 'WON';
  monster_points integer;
  victory_points integer := CASE WHEN won THEN 500 ELSE 0 END;
  health_points integer := CASE WHEN won THEN 10 * COALESCE((NEW."currentState"->>'hp')::integer, 0) ELSE 0 END;
  escape_points integer := CASE WHEN won THEN 25 * COALESCE((NEW."currentState"->>'escapes')::integer, 0) ELSE 0 END;
BEGIN
  SELECT
    count(*) FILTER (WHERE type = 'MONSTER_ATTACKED' AND (payload->>'hp')::integer > 0) AS kills,
    COALESCE(sum((payload->>'reward')::integer) FILTER (WHERE type = 'MONSTER_ATTACKED'), 0) AS earned,
    COALESCE(sum((payload->>'damage')::integer) FILTER (WHERE type = 'MONSTER_ATTACKED'), 0) AS damage,
    max(payload->'card'->>'id') FILTER (WHERE type = 'MONSTER_ATTACKED' AND (payload->>'hp')::integer = 0) AS killer,
    count(*) FILTER (WHERE type = 'ROOM_COMPLETED') AS rooms,
    count(*) FILTER (WHERE type = 'ROOM_ESCAPED') AS escapes,
    COALESCE(sum((payload->>'healed')::integer) FILTER (WHERE type = 'POTION_CONSUMED'), 0) AS healed,
    COALESCE(sum((payload->'offer'->>'price')::integer) FILTER (WHERE type = 'ITEM_PURCHASED'), 0) AS spent,
    COALESCE(sum((payload->'card'->>'value')::integer) FILTER (
      WHERE type = 'MONSTER_ATTACKED' AND (payload->>'hp')::integer > 0
    ), 0) AS ranks
  INTO stats FROM "GameEvent" WHERE "gameId" = NEW.id;

  monster_points := 10 * stats.ranks;
  NEW.score := monster_points + victory_points + health_points + escape_points;
  NEW.summary := jsonb_build_object(
    'scoringVersion', 1,
    'points', jsonb_build_object('monsters', monster_points, 'victory', victory_points,
                                 'health', health_points, 'escapes', escape_points),
    'monstersDefeated', stats.kills, 'killedBy', stats.killer,
    'damageTaken', stats.damage, 'healthRestored', stats.healed,
    'goldEarned', stats.earned, 'goldSpent', stats.spent,
    -- The engine resolves victory before emitting ROOM_COMPLETED for the final room.
    'roomsCleared', stats.rooms + won::integer, 'escapesUsed', stats.escapes
  );
  RETURN NEW;
END $$;

CREATE TRIGGER finish_run BEFORE INSERT OR UPDATE OF status ON "Game"
FOR EACH ROW WHEN (NEW.status IN ('WON', 'LOST')) EXECUTE FUNCTION finish_run_v1();

-- The ALTER TABLE lock excludes concurrent writes until commit. Reuse exactly
-- the same calculation for historical outcomes, leaving all ledger rows intact.
ALTER TABLE "Game" DISABLE TRIGGER game_guard;
UPDATE "Game" SET status = status WHERE status IN ('WON', 'LOST') AND summary IS NULL;
ALTER TABLE "Game" ENABLE TRIGGER game_guard;

ALTER TABLE "Game" ADD CONSTRAINT game_results CHECK (
  CASE WHEN status IN ('WON', 'LOST') THEN score IS NOT NULL AND summary IS NOT NULL
       ELSE score IS NULL AND summary IS NULL END
);
COMMIT;
