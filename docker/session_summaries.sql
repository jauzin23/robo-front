BEGIN;
ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS summary jsonb,
 ADD COLUMN IF NOT EXISTS details_purged boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS details_expired_at timestamptz,
 ADD COLUMN IF NOT EXISTS configuracao jsonb;
ALTER TABLE gta_servers ADD COLUMN IF NOT EXISTS ocr_config jsonb;
CREATE INDEX IF NOT EXISTS idx_sessoes_user_inicio ON sessoes(id_utilizador,inicio_em DESC);
CREATE INDEX IF NOT EXISTS idx_sessoes_fim_em ON sessoes(fim_em);
CREATE INDEX IF NOT EXISTS vv_recent ON sessoes(inicio_em DESC,id);
CREATE INDEX IF NOT EXISTS vv_pending_summary ON sessoes(fim_em) WHERE fim_em IS NOT NULL AND summary IS NULL;
CREATE INDEX IF NOT EXISTS vv_retention ON sessoes(fim_em) WHERE NOT details_purged AND summary IS NOT NULL;
CREATE INDEX IF NOT EXISTS vv_timeline ON session_events(session_id,COALESCE(received_at,ts),id);
CREATE INDEX IF NOT EXISTS vv_kind_time ON session_events(session_id,tipo,ts,id);
CREATE INDEX IF NOT EXISTS vv_failures ON session_events(session_id)
 WHERE tipo LIKE '%CRASH%' OR tipo='FATAL_ERROR';
CREATE INDEX IF NOT EXISTS vv_stops ON session_events(session_id,ts)
 WHERE tipo LIKE '%CRASH%' OR tipo IN ('FATAL_ERROR','BOT_STOP','ADMIN_STOP');

-- Invalid legacy telemetry must not break an entire page of sessions.
CREATE OR REPLACE FUNCTION vv_counter(v text) RETURNS integer LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT CASE WHEN v ~ '^[0-9]{1,9}$' THEN v::int END
$$;

CREATE OR REPLACE FUNCTION vv_progress(sid uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE first_left integer; last_left integer; goal_left integer; done integer;
BEGIN
 SELECT vv_counter(meta->>'remaining') INTO first_left FROM session_events
 WHERE session_id=sid AND tipo='ACTIONS_UPDATE' ORDER BY ts,id LIMIT 1;
 SELECT vv_counter(meta->>'remaining') INTO last_left FROM session_events
 WHERE session_id=sid AND tipo='ACTIONS_UPDATE' ORDER BY ts DESC,id DESC LIMIT 1;
 SELECT vv_counter(meta->>'remaining') INTO goal_left FROM session_events
 WHERE session_id=sid AND tipo='GOAL_REACHED' ORDER BY ts DESC,id DESC LIMIT 1;
 SELECT vv_counter(meta->>'actions_done') INTO done FROM session_events
 WHERE session_id=sid AND tipo IN ('GOAL_REACHED','BOT_STOP') AND meta->>'actions_done' IS NOT NULL
 ORDER BY ts DESC,id DESC LIMIT 1;
 RETURN jsonb_build_object('actions',coalesce(nullif(done,0),greatest(0,first_left-last_left)),
 'remaining',coalesce(goal_left,last_left),
 'failed',EXISTS(SELECT FROM session_events WHERE session_id=sid AND (tipo LIKE '%CRASH%' OR tipo='FATAL_ERROR')),
 'window',(SELECT meta->>'window' FROM session_events WHERE session_id=sid AND tipo='BOT_START'
 AND meta->>'window'<>'' ORDER BY ts,id LIMIT 1));
END $$;

CREATE OR REPLACE FUNCTION vv_snapshot(sid uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT vv_progress(sid) || jsonb_build_object(
 'errors',count(*) FILTER(WHERE tipo ~ 'ERROR|CRASH|FATAL|TIMEOUT|BOT_UNSTICK'),
 'events',count(*),
 'invalid',count(*) FILTER (WHERE (tipo IN ('GOAL_REACHED','BOT_STOP') AND meta->>'actions_done' IS NOT NULL AND vv_counter(meta->>'actions_done') IS NULL)
 OR (tipo='ACTIONS_UPDATE' AND vv_counter(meta->>'remaining') IS NULL)))
 FROM session_events WHERE session_id=sid
$$;

-- Late arrivals invalidate cached results, but cannot reopen a purged timeline.
CREATE OR REPLACE FUNCTION vv_invalidate_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE archived timestamptz; cached boolean;
BEGIN
 SELECT details_expired_at, summary IS NOT NULL INTO archived,cached FROM sessoes WHERE id=NEW.session_id FOR KEY SHARE;
 IF archived IS NOT NULL THEN RAISE EXCEPTION 'Session details expired' USING ERRCODE='23514'; END IF;
 IF cached THEN UPDATE sessoes SET summary=NULL WHERE id=NEW.session_id; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS vv_late_event ON session_events;
CREATE TRIGGER vv_late_event BEFORE INSERT ON session_events FOR EACH ROW EXECUTE FUNCTION vv_invalidate_snapshot();

-- OFFSET 0 is an intentional projection barrier. A single indexed lookup
-- serves duration, state and error detection for each live session.
CREATE OR REPLACE VIEW vv_presence AS
 SELECT s.*,seen.last_seen,
 CASE WHEN fim_em IS NULL AND last_seen>=now()-interval '2 minutes' AND NOT EXISTS
 (SELECT 1 FROM session_events e WHERE e.session_id=s.id AND (tipo LIKE '%CRASH%' OR tipo IN ('FATAL_ERROR','BOT_STOP','ADMIN_STOP')))
 THEN 'ativa' ELSE 'concluida' END AS estado
 FROM sessoes s CROSS JOIN LATERAL (
 SELECT CASE WHEN s.fim_em IS NULL THEN greatest(s.web_seen,s.inicio_em,
 (SELECT coalesce(received_at,ts) FROM session_events WHERE session_id=s.id ORDER BY coalesce(received_at,ts) DESC,id DESC LIMIT 1)) END last_seen
 OFFSET 0) seen;

CREATE OR REPLACE VIEW vv_sessions AS
 SELECT id,inicio_em,fim_em,hwid,servidor,configuracao,terminal_reason,id_utilizador,details_expired_at,
 coalesce(nullif(janela_processo,'Desconhecida'),p->>'window','FiveM') AS janela_processo,
 extract(epoch from coalesce(fim_em,last_seen)-inicio_em)::int AS duracao_segundos,
 estado,
 (p->>'failed')::boolean OR (fim_em IS NULL AND last_seen<now()-interval '2 minutes') AS tem_erro,
 (p->>'actions')::integer AS acoes_recolhidas,(p->>'remaining')::integer AS acoes_restantes,
 (p->>'errors')::integer AS erros,(p->>'events')::integer AS total_eventos
 FROM vv_presence s CROSS JOIN LATERAL (
 SELECT coalesce(s.summary,vv_progress(s.id)) AS p OFFSET 0) metrics;
COMMIT;
