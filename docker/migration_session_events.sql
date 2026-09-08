-- Migração para suporte a telemetria e timeline de sessões
CREATE TABLE IF NOT EXISTS session_events (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   UUID        NOT NULL REFERENCES sessoes (id) ON DELETE CASCADE,
  tipo         TEXT        NOT NULL,
  ts           TIMESTAMPTZ NOT NULL DEFAULT now(),
  meta         JSONB
);

CREATE INDEX IF NOT EXISTS idx_session_events_session_id ON session_events (session_id);
CREATE INDEX IF NOT EXISTS idx_session_events_ts         ON session_events (ts ASC);
