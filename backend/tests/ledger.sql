-- Run with psql -v ON_ERROR_STOP=1. All fixtures roll back.
BEGIN;
DO $$
DECLARE
  player_id uuid := gen_random_uuid();
  game_id uuid := gen_random_uuid();
  expired_id uuid := gen_random_uuid();
  deck jsonb := to_jsonb(ARRAY(SELECT generate_series(1,44)));
BEGIN
  INSERT INTO "Player"(id) VALUES (player_id);
  BEGIN
    INSERT INTO "Game"(id,"roomId","playerId","rulesVersion","initialDeck","currentState")
    VALUES (gen_random_uuid(),gen_random_uuid(),player_id,'test','[]','{}');
    RAISE EXCEPTION 'Expected invalid deck to fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO "Game"(id,"roomId","playerId","rulesVersion","initialDeck","currentState")
  VALUES (game_id,game_id,player_id,'test',deck,'{}');
  INSERT INTO "GameEvent"(id,"gameId",sequence,"actionId",type,payload)
  VALUES (gen_random_uuid(),game_id,1,gen_random_uuid(),'GAME_STARTED','{}');
  IF NOT EXISTS (SELECT FROM "GameLedger" WHERE "gameId"=game_id AND "playingDeck"='original'
    AND "endedAt" IS NULL AND "expiresAt"-"startedAt"=interval '336 hours') THEN
    RAISE EXCEPTION 'Incorrect ledger metadata';
  END IF;
  BEGIN
    UPDATE "GameEvent" SET type='changed' WHERE "gameId"=game_id;
    RAISE EXCEPTION 'Ledger allowed an edit' USING ERRCODE='23514';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Game ledger is append-only' THEN RAISE; END IF;
  END;
  UPDATE "Game" SET status='WON',"endedAt"=now() WHERE id=game_id;
  IF NOT EXISTS (SELECT FROM "GameLedger" WHERE "gameId"=game_id AND status='WON'
    AND "endedAt" IS NOT NULL) THEN RAISE EXCEPTION 'Missing end time'; END IF;
  BEGIN
    UPDATE "Game" SET score=9999 WHERE id=game_id;
    RAISE EXCEPTION 'Closed score was writable' USING ERRCODE='23514';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Game is closed or immutable setup was changed' THEN RAISE; END IF;
  END;
  game_id := gen_random_uuid();
  INSERT INTO "Game"(id,"roomId","playerId","rulesVersion","initialDeck","currentState")
  VALUES (game_id,game_id,player_id,'test',deck,'{"hp":0,"escapes":2}');
  INSERT INTO "GameEvent"(id,"gameId",sequence,"actionId",type,payload) VALUES
    (gen_random_uuid(),game_id,1,gen_random_uuid(),'ROOM_ESCAPED','{}'),
    (gen_random_uuid(),game_id,2,gen_random_uuid(),'POTION_CONSUMED','{"healed":0}'),
    (gen_random_uuid(),game_id,3,gen_random_uuid(),'MONSTER_ATTACKED',
      '{"card":{"id":"clubs-14","value":14},"damage":10,"hp":0,"reward":0}');
  UPDATE "Game" SET status='LOST',"endedAt"=now() WHERE id=game_id;
  IF NOT EXISTS (SELECT FROM "Game" WHERE id=game_id AND score=0 AND summary @>
    '{"scoringVersion":1,"escapesUsed":1,"healthRestored":0,"roomsCleared":0,"monstersDefeated":0,"killedBy":"clubs-14"}')
  THEN RAISE EXCEPTION 'Zero-point defeat was recorded incorrectly'; END IF;
  INSERT INTO "Game"(id,"roomId","playerId","rulesVersion","playingDeck","initialDeck","currentState","startedAt")
  VALUES (expired_id,expired_id,player_id,'test','future','[]','{}',now()-interval '15 days');
  BEGIN
    INSERT INTO "GameEvent"(id,"gameId",sequence,"actionId",type,payload)
    VALUES (gen_random_uuid(),expired_id,1,gen_random_uuid(),'STRIKE','{}');
    RAISE EXCEPTION 'Expired game accepted an action' USING ERRCODE='23514';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Game is missing or closed' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
