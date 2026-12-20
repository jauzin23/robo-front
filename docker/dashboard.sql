BEGIN;
CREATE TABLE IF NOT EXISTS dashboard_tokens (
 digest text PRIMARY KEY, owner_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
 issued_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '6 hours'
);
CREATE INDEX IF NOT EXISTS dashboard_expiry ON dashboard_tokens(expires_at);
CREATE OR REPLACE FUNCTION invalidate_dashboard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM dashboard_tokens WHERE owner_id=OLD.id;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dashboard_revoke ON usuarios;
CREATE TRIGGER dashboard_revoke AFTER UPDATE OF chave,bloqueado,chave_expira_em,role ON usuarios
 FOR EACH ROW WHEN (OLD.chave IS DISTINCT FROM NEW.chave OR OLD.bloqueado IS DISTINCT FROM NEW.bloqueado OR OLD.chave_expira_em IS DISTINCT FROM NEW.chave_expira_em OR OLD.role IS DISTINCT FROM NEW.role)
 EXECUTE FUNCTION invalidate_dashboard();
ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS web_seen timestamptz,
 ADD COLUMN IF NOT EXISTS web_seq bigint NOT NULL DEFAULT -1,
 ADD COLUMN IF NOT EXISTS web_paused boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS web_ms bigint NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS web_total integer,
 ADD COLUMN IF NOT EXISTS web_left integer;
-- Fail on duplicates, never silently end live sessions.
CREATE UNIQUE INDEX IF NOT EXISTS one_live_session ON sessoes(id_utilizador) WHERE fim_em IS NULL;
COMMIT;
