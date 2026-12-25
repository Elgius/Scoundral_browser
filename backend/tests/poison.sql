BEGIN;
DO $$
DECLARE
  player_id uuid := gen_random_uuid();
  game_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO "Player"(id) VALUES (player_id);
  INSERT INTO "Game"(id,"roomId","playerId","rulesVersion","playingDeck","initialDeck","currentState")
  VALUES (game_id,game_id,player_id,'test','green',to_jsonb(ARRAY(SELECT generate_series(1,44))),'{"hp":0}');
  INSERT INTO "GameEvent"(id,"gameId",sequence,"actionId",type,payload) VALUES
    (gen_random_uuid(),game_id,1,gen_random_uuid(),'MONSTER_ATTACKED','{"damage":4,"hp":2,"reward":4,"card":{"value":4}}'),
    (gen_random_uuid(),game_id,2,gen_random_uuid(),'POISON_DAMAGE','{"damage":2,"hp":0}');
  UPDATE "Game" SET status='LOST',"endedAt"=now() WHERE id=game_id;
  IF NOT EXISTS (SELECT FROM "Game" WHERE id=game_id AND score=40
    AND summary @> '{"damageTaken":6,"killedBy":"poison","monstersDefeated":1}') THEN
    RAISE EXCEPTION 'Poison damage or kill credit was incorrect';
  END IF;
END $$;
ROLLBACK;
