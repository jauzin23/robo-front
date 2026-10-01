-- VaiVarrer Database Schema
-- Executed automatically on first Postgres boot via docker-entrypoint-initdb.d

-- ============================================================
-- UTILIZADORES (Clientes)
-- ============================================================
CREATE TABLE IF NOT EXISTS usuarios (
  id            TEXT        PRIMARY KEY,                        -- Discord User ID
  nome_utilizador TEXT,
  hwid          TEXT,                                           -- Hardware ID (binds key to machine)
  chave         TEXT        UNIQUE NOT NULL,                    -- License key
  chave_tipo    TEXT        NOT NULL DEFAULT 'vitalicio',       -- 'vitalicio' | 'uma_semana' | 'um_mes'
  chave_expira_em TIMESTAMPTZ,                                  -- NULL = vitalício
  role          TEXT        NOT NULL DEFAULT 'cliente',         -- 'cliente' | 'admin'
  id_criado_por TEXT,                                           -- Discord ID of admin who created
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migrações idempotentes de colunas descontinuadas
ALTER TABLE usuarios DROP COLUMN IF EXISTS pais;
ALTER TABLE usuarios DROP COLUMN IF EXISTS fuso_horario;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS bloqueado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS discord_id TEXT;

CREATE INDEX IF NOT EXISTS idx_usuarios_chave ON usuarios (chave);
CREATE INDEX IF NOT EXISTS idx_usuarios_hwid  ON usuarios (hwid);
CREATE INDEX IF NOT EXISTS idx_usuarios_discord_id ON usuarios (discord_id);

-- ============================================================
-- INCIDENTES DE SEGURANÇA (HWID mismatch e acessos indevidos)
-- ============================================================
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

-- ============================================================
-- SESSÕES (Rastreio de execuções do bot)
-- ============================================================
CREATE TABLE IF NOT EXISTS sessoes (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  id_utilizador   TEXT        NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  hwid            TEXT,
  servidor        TEXT,
  janela_processo TEXT,
  configuracao    JSONB,
  inicio_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  fim_em          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sessoes_utilizador ON sessoes (id_utilizador);
CREATE INDEX IF NOT EXISTS idx_sessoes_ativa      ON sessoes (id_utilizador) WHERE fim_em IS NULL;

-- ============================================================
-- SERVIDORES GTA (Cada servidor tem os seus modelos YOLO)
-- ============================================================
CREATE TABLE IF NOT EXISTS gta_servers (
  id          TEXT        PRIMARY KEY,                          -- slug: 'fearless', 'atlantic-rp'
  name        TEXT        NOT NULL,
  logo_url    TEXT,
  ativo       BOOLEAN     NOT NULL DEFAULT TRUE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- MODELOS DOS SERVIDORES (ficheiros .pt encriptados em AES-256)
-- ============================================================
CREATE TABLE IF NOT EXISTS server_bots (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id   TEXT        NOT NULL REFERENCES gta_servers (id) ON DELETE CASCADE,
  version     TEXT        NOT NULL,                             -- semver: '1.0.0'
  filename    TEXT        NOT NULL,                             -- nome do ficheiro no volume /data/models
  sha256      TEXT,                                             -- SHA256 do ficheiro encriptado (verificação integridade)
  size_bytes  BIGINT,
  is_latest   BOOLEAN     NOT NULL DEFAULT FALSE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_server_bots_server  ON server_bots (server_id);
CREATE INDEX IF NOT EXISTS idx_server_bots_latest  ON server_bots (server_id) WHERE is_latest = TRUE;

-- Garante que só existe 1 "latest" por servidor
CREATE UNIQUE INDEX IF NOT EXISTS idx_server_bots_one_latest
  ON server_bots (server_id)
  WHERE is_latest = TRUE;

-- ============================================================
-- TOKENS DE REFRESH (JWT refresh token store)
-- ============================================================
CREATE TABLE IF NOT EXISTS tokens_refresh (
  jti         UUID        PRIMARY KEY,
  tipo        TEXT        NOT NULL,                             -- 'cliente' | 'admin'
  id_sujeito  TEXT        NOT NULL,
  digest      TEXT        NOT NULL,                             -- SHA256 do token (nunca guardamos o token raw)
  expira_em   TIMESTAMPTZ NOT NULL,
  revogado_em TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tokens_refresh_sujeito ON tokens_refresh (id_sujeito);

-- ============================================================
-- LOGS DE AUDITORIA (Acções administrativas)
-- ============================================================
CREATE TABLE IF NOT EXISTS logs_auditoria (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  id_utilizador_afetado TEXT,
  id_administrador      TEXT,
  acao                  TEXT        NOT NULL,
  detalhes              JSONB,
  criado_em             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_logs_auditoria_utilizador ON logs_auditoria (id_utilizador_afetado);
CREATE INDEX IF NOT EXISTS idx_logs_auditoria_data       ON logs_auditoria (criado_em DESC);

-- ============================================================
-- EVENTOS DE SESSÃO (Timeline / Telemetria do Bot em tempo real)
-- ============================================================
CREATE TABLE IF NOT EXISTS session_events (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   UUID        NOT NULL REFERENCES sessoes (id) ON DELETE CASCADE,
  tipo         TEXT        NOT NULL,                             -- 'SWEEP_START', 'TARGET_LOCKED', etc.
  ts           TIMESTAMPTZ NOT NULL DEFAULT now(),
  meta         JSONB
);

CREATE INDEX IF NOT EXISTS idx_session_events_session_id ON session_events (session_id);
CREATE INDEX IF NOT EXISTS idx_session_events_ts         ON session_events (ts ASC);
