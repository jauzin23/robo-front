import pg from "pg";
import { logger } from "./lib/logger.js";

const { Pool } = pg;

export function createPool(databaseUrl) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
  });

  // Garantir tabelas e índices necessários de telemetria / eventos de sessão
  pool
    .query(`
      CREATE TABLE IF NOT EXISTS session_events (
        id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id   UUID        NOT NULL REFERENCES sessoes (id) ON DELETE CASCADE,
        tipo         TEXT        NOT NULL,
        ts           TIMESTAMPTZ NOT NULL DEFAULT now(),
        meta         JSONB
      );
      CREATE INDEX IF NOT EXISTS idx_session_events_session_id ON session_events (session_id);
      CREATE INDEX IF NOT EXISTS idx_session_events_ts         ON session_events (ts ASC);
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bloqueado BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE gta_servers ADD COLUMN IF NOT EXISTS ocr_config JSONB;
    `)
    .catch((err) => {
      logger.warn({ err }, "Aviso ao verificar/criar tabela session_events");
    });

  return pool;
}

