BEGIN;
ALTER TABLE session_events ADD COLUMN IF NOT EXISTS received_at timestamptz,
 ADD COLUMN IF NOT EXISTS source text, ADD COLUMN IF NOT EXISTS client_seq bigint;
-- Existing rows have no reliable reception time.
ALTER TABLE session_events ALTER COLUMN received_at SET DEFAULT clock_timestamp();
ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS terminal_reason text,
 ADD COLUMN IF NOT EXISTS terminal_priority integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS events_session_received ON session_events(session_id,received_at,id);

CREATE OR REPLACE FUNCTION vv_record_terminal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  reason text := NEW.meta->>'reason';
  code text;
  priority integer;
BEGIN
  CASE
    WHEN NEW.tipo='ADMIN_STOP' THEN code:='ADMIN_STOP'; priority:=100;
    WHEN NEW.tipo='TIMEOUT' OR reason='TIMEOUT_MAX_RELOCATIONS' OR NEW.meta->>'status'='preso' THEN
      code:=CASE WHEN reason IN ('TIMEOUT_MAX_RELOCATIONS','max_relocations_exceeded') OR NEW.meta->>'status'='preso'
                 THEN 'TIMEOUT_MAX_RELOCATIONS' ELSE 'TIMEOUT' END; priority:=90;
    WHEN NEW.tipo='GOAL_REACHED' OR reason LIKE 'GOAL\_%' THEN code:='GOAL_REACHED'; priority:=80;
    WHEN NEW.tipo IN ('BOT_CRASH','FATAL_ERROR') THEN code:='BOT_CRASH'; priority:=70;
    WHEN reason='USER_STOP_BUTTON' OR reason LIKE 'USER\_KEY\_%' THEN
      code:=CASE WHEN reason='USER_STOP_BUTTON' THEN reason ELSE 'USER_KEY_STOP' END; priority:=40;
    ELSE code:='SESSION_CLOSED'; priority:=10;
  END CASE;
  UPDATE sessoes SET terminal_reason=code, terminal_priority=priority,
    fim_em=COALESCE(fim_em,now()) WHERE id=NEW.session_id AND terminal_priority<priority;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS vv_terminal ON session_events;
CREATE TRIGGER vv_terminal AFTER INSERT ON session_events FOR EACH ROW
 WHEN (NEW.tipo IN ('ADMIN_STOP','TIMEOUT','BOT_STOP','GOAL_REACHED','BOT_CRASH','FATAL_ERROR','SESSION_STOP','SESSION_END'))
 EXECUTE FUNCTION vv_record_terminal();
COMMIT;
