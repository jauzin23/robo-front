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
      ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS web_seen TIMESTAMPTZ;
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
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS discord_id TEXT;
      CREATE INDEX IF NOT EXISTS idx_usuarios_discord_id ON usuarios (discord_id);
      ALTER TABLE gta_servers ADD COLUMN IF NOT EXISTS ocr_config JSONB;

      CREATE TABLE IF NOT EXISTS incidentes_seguranca (
        id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        tipo            TEXT        NOT NULL,
        id_utilizador   TEXT        REFERENCES usuarios (id) ON DELETE SET NULL,
        chave           TEXT,
        hwid_registado  TEXT,
        hwid_tentativa  TEXT,
        detalhes        JSONB,
        ts              TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_incidentes_seguranca_ts ON incidentes_seguranca (ts DESC);
      CREATE INDEX IF NOT EXISTS idx_sessoes_user_inicio ON sessoes (id_utilizador, inicio_em DESC);
      CREATE INDEX IF NOT EXISTS idx_sessoes_fim_em ON sessoes (fim_em);
      ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS configuracao JSONB;
    `)
    .catch((err) => {
      logger.warn({ err }, "Aviso ao verificar/criar tabela session_events e indices");
    });

  return pool;
}

