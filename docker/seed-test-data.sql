-- Seed realistic demo / test data for testing VaiVarrer Admin v2

-- 1. Servidores GTA
INSERT INTO gta_servers (id, name, logo_url, ativo, criado_em)
VALUES 
  ('fearless', 'Fearless RP', 'https://via.placeholder.com/80/7950f2/ffffff?text=FRP', true, NOW() - INTERVAL '30 days'),
  ('atlantic-rp', 'Atlantic RP', 'https://via.placeholder.com/80/228be6/ffffff?text=ARP', true, NOW() - INTERVAL '20 days'),
  ('porto-real', 'Porto Real RP', 'https://via.placeholder.com/80/40c057/ffffff?text=PRP', false, NOW() - INTERVAL '10 days')
ON CONFLICT (id) DO NOTHING;

-- 2. Modelos YOLO
INSERT INTO server_bots (id, server_id, version, filename, sha256, size_bytes, is_latest, criado_em)
VALUES 
  ('a1000000-0000-0000-0000-000000000001', 'fearless', '1.2.0', 'fearless_yolov8n_v1.2.0.pt.enc', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 6450000, true, NOW() - INTERVAL '3 days'),
  ('a1000000-0000-0000-0000-000000000002', 'fearless', '1.1.0', 'fearless_yolov8n_v1.1.0.pt.enc', 'd41d8cd98f00b204e9800998ecf8427e', 6420000, false, NOW() - INTERVAL '15 days'),
  ('a1000000-0000-0000-0000-000000000003', 'atlantic-rp', '2.0.1', 'atlantic_yolo11s_v2.0.1.pt.enc', 'fa531b2628469a8b1cb3b1716ec88f15895786f443b74e1d6d84b256beff7a63', 9800000, true, NOW() - INTERVAL '1 day')
ON CONFLICT (id) DO NOTHING;

-- 3. Utilizadores / Licenças
INSERT INTO usuarios (id, nome_utilizador, hwid, chave, chave_tipo, chave_expira_em, role, bloqueado, criado_em)
VALUES
  ('user-101', 'TiagoSilva', 'HWID-A1B2-C3D4-E5F6', 'VV-PRO-1001-AABB', 'vitalicio', NULL, 'cliente', false, NOW() - INTERVAL '25 days'),
  ('user-102', 'PedroSantos', 'HWID-B2C3-D4E5-F6A1', 'VV-PRO-1002-CCDD', 'um_mes', NOW() + INTERVAL '18 days', 'cliente', false, NOW() - INTERVAL '12 days'),
  ('user-103', 'LucasFerreira', 'HWID-C3D4-E5F6-A1B2', 'VV-WEEK-1003-EEFF', 'uma_semana', NOW() - INTERVAL '2 days', 'cliente', false, NOW() - INTERVAL '9 days'),
  ('user-104', 'Infrator99', 'HWID-D4E5-F6A1-B2C3', 'VV-SUS-1004-GGHH', 'um_mes', NOW() + INTERVAL '5 days', 'cliente', true, NOW() - INTERVAL '7 days'),
  ('user-105', 'MarianaCosta', 'HWID-E5F6-A1B2-C3D4', 'VV-PRO-1005-IIJJ', 'vitalicio', NULL, 'cliente', false, NOW() - INTERVAL '4 days')
ON CONFLICT (id) DO NOTHING;

-- 4. Sessões
INSERT INTO sessoes (id, id_utilizador, hwid, servidor, janela_processo, configuracao, inicio_em, fim_em)
VALUES
  -- Sessão Ativa 1
  ('b1000000-0000-0000-0000-000000000001', 'user-101', 'HWID-A1B2-C3D4-E5F6', 'fearless', 'FiveM_b2699_GTAProcess.exe', '{"velocidade": 1.2, "anti_afk": true, "auto_loot": true}'::jsonb, NOW() - INTERVAL '52 minutes', NULL),
  -- Sessão Ativa 2
  ('b1000000-0000-0000-0000-000000000002', 'user-102', 'HWID-B2C3-D4E5-F6A1', 'atlantic-rp', 'FiveM_b2802_GTAProcess.exe', '{"velocidade": 1.0, "anti_afk": true, "auto_loot": true}'::jsonb, NOW() - INTERVAL '18 minutes', NULL),
  -- Sessões Concluídas (Recentes / Semana)
  ('b1000000-0000-0000-0000-000000000003', 'user-101', 'HWID-A1B2-C3D4-E5F6', 'fearless', 'FiveM_b2699_GTAProcess.exe', '{"velocidade": 1.2}'::jsonb, NOW() - INTERVAL '6 hours', NOW() - INTERVAL '3 hours'),
  ('b1000000-0000-0000-0000-000000000004', 'user-102', 'HWID-B2C3-D4E5-F6A1', 'atlantic-rp', 'FiveM_b2802_GTAProcess.exe', '{"velocidade": 1.0}'::jsonb, NOW() - INTERVAL '1 day 5 hours', NOW() - INTERVAL '1 day 1 hour'),
  ('b1000000-0000-0000-0000-000000000005', 'user-105', 'HWID-E5F6-A1B2-C3D4', 'fearless', 'FiveM_b2699_GTAProcess.exe', '{"velocidade": 1.1}'::jsonb, NOW() - INTERVAL '2 days 7 hours', NOW() - INTERVAL '2 days 3 hours'),
  ('b1000000-0000-0000-0000-000000000006', 'user-101', 'HWID-A1B2-C3D4-E5F6', 'fearless', 'FiveM_b2699_GTAProcess.exe', '{"velocidade": 1.2}'::jsonb, NOW() - INTERVAL '3 days 8 hours', NOW() - INTERVAL '3 days 4 hours'),
  ('b1000000-0000-0000-0000-000000000007', 'user-102', 'HWID-B2C3-D4E5-F6A1', 'atlantic-rp', 'FiveM_b2802_GTAProcess.exe', '{"velocidade": 1.0}'::jsonb, NOW() - INTERVAL '4 days 9 hours', NOW() - INTERVAL '4 days 5 hours'),
  ('b1000000-0000-0000-0000-000000000008', 'user-105', 'HWID-E5F6-A1B2-C3D4', 'fearless', 'FiveM_b2699_GTAProcess.exe', '{"velocidade": 1.1}'::jsonb, NOW() - INTERVAL '5 days 4 hours', NOW() - INTERVAL '5 days 1 hour')
ON CONFLICT (id) DO NOTHING;

-- 5. Eventos de Telemetria (session_events) com cócós apanhados
DELETE FROM session_events;

INSERT INTO session_events (id, session_id, tipo, ts, meta)
VALUES
  -- Ativa 1 (user-101, fearless) - 28 cócós apanhados, evento recente (30s) para estar ativa
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000001', 'BOT_START', NOW() - INTERVAL '52 minutes', '{"servidor": "fearless", "resolucao": "1920x1080"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000001', 'TARGET_LOCKED', NOW() - INTERVAL '45 minutes', '{"label": "coco", "confidence": 0.94}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000001', 'ACTIONS_UPDATE', NOW() - INTERVAL '30 minutes', '{"remaining": 100, "total": 100}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000001', 'TARGET_LOCKED', NOW() - INTERVAL '15 minutes', '{"label": "coco", "confidence": 0.91}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000001', 'ACTIONS_UPDATE', NOW() - INTERVAL '30 seconds', '{"remaining": 72, "total": 100}'::jsonb),

  -- Ativa 2 (user-102, atlantic-rp) - 15 cócós apanhados, evento recente (20s) para estar ativa
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000002', 'BOT_START', NOW() - INTERVAL '18 minutes', '{"servidor": "atlantic-rp", "resolucao": "2560x1440"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000002', 'TARGET_LOCKED', NOW() - INTERVAL '10 minutes', '{"label": "coco", "confidence": 0.88}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000002', 'ACTIONS_UPDATE', NOW() - INTERVAL '8 minutes', '{"remaining": 50, "total": 50}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000002', 'ACTIONS_UPDATE', NOW() - INTERVAL '20 seconds', '{"remaining": 35, "total": 50}'::jsonb),

  -- Sessões Anteriores (Histórico com centenas de cócós)
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000003', 'BOT_START', NOW() - INTERVAL '6 hours', '{"servidor": "fearless"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000003', 'GOAL_REACHED', NOW() - INTERVAL '3 hours', '{"actions_done": 84, "remaining": 0}'::jsonb),

  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000004', 'BOT_START', NOW() - INTERVAL '1 day 5 hours', '{"servidor": "atlantic-rp"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000004', 'GOAL_REACHED', NOW() - INTERVAL '1 day 1 hour', '{"actions_done": 115, "remaining": 0}'::jsonb),

  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000005', 'BOT_START', NOW() - INTERVAL '2 days 7 hours', '{"servidor": "fearless"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000005', 'GOAL_REACHED', NOW() - INTERVAL '2 days 3 hours', '{"actions_done": 96, "remaining": 0}'::jsonb),
  
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000006', 'BOT_START', NOW() - INTERVAL '3 days 8 hours', '{"servidor": "fearless"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000006', 'GOAL_REACHED', NOW() - INTERVAL '3 days 4 hours', '{"actions_done": 142, "remaining": 0}'::jsonb),

  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000007', 'BOT_START', NOW() - INTERVAL '4 days 9 hours', '{"servidor": "atlantic-rp"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000007', 'GOAL_REACHED', NOW() - INTERVAL '4 days 5 hours', '{"actions_done": 105, "remaining": 0}'::jsonb),

  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000008', 'BOT_START', NOW() - INTERVAL '5 days 4 hours', '{"servidor": "fearless"}'::jsonb),
  (gen_random_uuid(), 'b1000000-0000-0000-0000-000000000008', 'GOAL_REACHED', NOW() - INTERVAL '5 days 1 hour', '{"actions_done": 78, "remaining": 0}'::jsonb);

-- 6. Incidentes de Segurança
INSERT INTO incidentes_seguranca (id, tipo, id_utilizador, chave, hwid_registado, hwid_tentativa, detalhes, ts)
VALUES
  (gen_random_uuid(), 'HWID_MISMATCH', 'user-104', 'VV-SUS-1004-GGHH', 'HWID-D4E5-F6A1-B2C3', 'HWID-ROGUE-9999-FAKE', '{"motivo": "Tentativa de login de computador desconhecido", "ip": "188.82.10.42"}'::jsonb, NOW() - INTERVAL '1 day 2 hours');

-- 7. Logs de Auditoria
INSERT INTO logs_auditoria (id, id_utilizador_afetado, id_administrador, acao, detalhes, criado_em)
VALUES
  (gen_random_uuid(), 'user-101', 'admin-master', 'LICENCA_CRIADA', '{"tipo": "vitalicio", "chave": "VV-PRO-1001-AABB"}'::jsonb, NOW() - INTERVAL '25 days'),
  (gen_random_uuid(), 'user-102', 'admin-master', 'LICENCA_CRIADA', '{"tipo": "um_mes", "chave": "VV-PRO-1002-CCDD"}'::jsonb, NOW() - INTERVAL '12 days'),
  (gen_random_uuid(), 'user-104', 'admin-security', 'UTILIZADOR_BLOQUEADO', '{"motivo": "Suspeita de partilha de chave com múltiplos HWIDs"}'::jsonb, NOW() - INTERVAL '1 day 2 hours'),
  (gen_random_uuid(), 'user-101', 'admin-master', 'HWID_RESET', '{"motivo": "Utilizador trocou de placa gráfica e motherboard"}'::jsonb, NOW() - INTERVAL '10 days');
