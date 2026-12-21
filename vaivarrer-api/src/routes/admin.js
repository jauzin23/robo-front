import { Router } from "express";
import { randomBytes, createCipheriv, createDecipheriv, createHash, randomUUID } from "node:crypto";
import { writeFileSync, readFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { join, extname } from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { sendLicenseKeyDM } from "../bot/index.js";
import { sessionEventsBus } from "../lib/sessionEventsBus.js";
import { requireRole } from "../middleware/auth.js";

const SCREENSHOT_TIMEOUT_MS = 25_000;

const MODELS_DIR = process.env.MODELS_DIR ?? "/data/models";
const UPLOADS_DIR =
  process.env.UPLOADS_DIR ??
  (process.env.DATA_DIR
    ? join(process.env.DATA_DIR, "uploads")
    : existsSync("/data/uploads")
    ? "/data/uploads"
    : join(process.cwd(), "uploads"));

// ─── Encripta buffer com AES-256-GCM usando chave derivada da env ─────────────
// Esta chave é a "chave mestra" que encripta os modelos em disco.
// A chave one-time por execução é gerada em models.js na hora do download.
function encryptForStorage(plainBuffer) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET must be defined to encrypt stored models");
  }
  const masterKey = Buffer.from(
    createHash("sha256")
      .update(secret)
      .digest(),
  ); // 32 bytes
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, nonce);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([nonce, encrypted, authTag]);
}

// ─── Desencripta buffer com AES-256-GCM usando chave derivada da env ───────────
function decryptFromStorage(encryptedBuffer) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET must be defined to decrypt stored models");
  }
  const masterKey = Buffer.from(
    createHash("sha256")
      .update(secret)
      .digest(),
  ); // 32 bytes
  const nonce = encryptedBuffer.subarray(0, 12);
  const authTag = encryptedBuffer.subarray(encryptedBuffer.length - 16);
  const ciphertext = encryptedBuffer.subarray(12, encryptedBuffer.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", masterKey, nonce);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function adminRoutes({ db }) {
  const router = Router();

  // ══════════════════════════════════════════════════════════════════════════
  // DASHBOARD & ESTATÍSTICAS UNIFICADAS
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/stats/dashboard - Resumo global unificado do painel de administração
  router.get("/stats/dashboard", async (req, res) => {
    void autoCloseStaleSessions();

    try {
      const [licRes, srvRes, sessRes, cocosRes] = await Promise.all([
        db.query(`
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE chave_tipo = 'vitalicio' OR (chave_expira_em IS NOT NULL AND chave_expira_em > now()))::int AS ativas
          FROM usuarios
        `),
        db.query(`
          SELECT
            (SELECT COUNT(*)::int FROM gta_servers) AS servidores_total,
            (SELECT COUNT(*)::int FROM server_bots) AS modelos_total
        `),
        db.query(`
          SELECT
            COUNT(s.id)::int AS sessoes_total,
            COUNT(s.id) FILTER (
              WHERE s.fim_em IS NULL 
              AND NOT EXISTS (
                SELECT 1 FROM session_events se
                WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
              )
              AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) >= now() - INTERVAL '2 minutes'
            )::int AS sessoes_ativas,
            COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(s.fim_em, now()) - s.inicio_em)::int), 0)::int AS tempo_total_segundos
          FROM sessoes s
        `),
        db.query(`
          WITH sessoes_com_cocos AS (
            SELECT
              s.id,
              s.inicio_em,
              COALESCE(
                (SELECT NULLIF((se.meta->>'actions_done')::int, 0) FROM session_events se WHERE se.session_id = s.id AND se.tipo IN ('GOAL_REACHED', 'BOT_STOP') AND se.meta->>'actions_done' IS NOT NULL ORDER BY se.ts DESC LIMIT 1),
                (
                  SELECT GREATEST(
                    0,
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts ASC LIMIT 1)
                    -
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                  )
                ),
                0
              ) AS cocos
            FROM sessoes s
          )
          SELECT
            COALESCE(SUM(cocos), 0)::int AS cocos_totais,
            COALESCE(SUM(cocos) FILTER (WHERE inicio_em >= now() - INTERVAL '7 days'), 0)::int AS cocos_semana,
            COALESCE(ROUND(AVG(cocos), 1), 0)::float AS media_cocos_per_sessao
          FROM sessoes_com_cocos
        `),
      ]);

      const lic = licRes.rows[0] || { total: 0, ativas: 0 };
      const srv = srvRes.rows[0] || { servidores_total: 0, modelos_total: 0 };
      const sess = sessRes.rows[0] || { sessoes_total: 0, sessoes_ativas: 0, tempo_total_segundos: 0 };
      const cocos = cocosRes.rows[0] || { cocos_totais: 0, cocos_semana: 0, media_cocos_per_sessao: 0 };

      return res.json({
        licencasTotal: lic.total ?? 0,
        licencasAtivas: lic.ativas ?? 0,
        sessoesAtivas: sess.sessoes_ativas ?? 0,
        servidoresTotal: srv.servidores_total ?? 0,
        modelosTotal: srv.modelos_total ?? 0,
        cocosTotais: cocos.cocos_totais ?? 0,
        cocosSemana: cocos.cocos_semana ?? 0,
        mediaCocosPerSessao: Number(cocos.media_cocos_per_sessao ?? 0),
        tempoTotalSegundos: sess.tempo_total_segundos ?? 0,
      });
    } catch (err) {
      console.error("Erro ao obter estatísticas unificadas do painel:", err);
      return res.status(500).json({ error: "Erro interno ao carregar estatísticas do painel" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ══════════════════════════════════════════════════════════════════════════
  // LICENÇAS & UTILIZADORES
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/licencas/stats - Resumo estatístico geral de licenças
  router.get("/licencas/stats", async (req, res) => {
    try {
      const r = await db.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE chave_tipo = 'vitalicio' OR (chave_expira_em IS NOT NULL AND chave_expira_em > now()))::int AS ativas,
          COUNT(*) FILTER (WHERE chave_tipo != 'vitalicio' AND chave_expira_em IS NOT NULL AND chave_expira_em <= now())::int AS expiradas,
          COUNT(*) FILTER (WHERE chave_tipo = 'vitalicio')::int AS vitalicias,
          COUNT(*) FILTER (WHERE hwid IS NOT NULL)::int AS com_hwid
        FROM usuarios
      `);
      return res.json(r.rows[0] || { total: 0, ativas: 0, expiradas: 0, vitalicias: 0, com_hwid: 0 });
    } catch (err) {
      console.error("Erro ao obter estatísticas de licenças:", err);
      return res.status(500).json({ error: "Erro interno ao carregar estatísticas de licenças" });
    }
  });

  // GET /admin/licencas - Listar todas as licenças com filtros e status computado
  router.get("/licencas", async (req, res) => {
    const { limit = 50, offset = 0, q, tipo, status } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    let where = "WHERE 1=1";
    const params = [lim, off];

    if (q) {
      params.push(`%${q}%`);
      where += ` AND (u.nome_utilizador ILIKE $${params.length} OR u.chave ILIKE $${params.length} OR u.id ILIKE $${params.length} OR u.hwid ILIKE $${params.length})`;
    }

    if (tipo && tipo !== "todos") {
      params.push(tipo);
      where += ` AND u.chave_tipo = $${params.length}`;
    }

    if (status === "expirada") {
      where += " AND u.chave_tipo != 'vitalicio' AND u.chave_expira_em IS NOT NULL AND u.chave_expira_em <= now()";
    } else if (status === "ativa") {
      where += " AND (u.chave_tipo = 'vitalicio' OR (u.chave_expira_em IS NOT NULL AND u.chave_expira_em > now()))";
    } else if (status === "vitalicio") {
      where += " AND u.chave_tipo = 'vitalicio'";
    }

    try {
      const r = await db.query(
        `SELECT u.id, u.nome_utilizador, u.discord_id, u.hwid, u.chave, u.chave_tipo,
                u.chave_expira_em AS expira_em, u.role, u.bloqueado, u.criado_em,
                CASE
                  WHEN u.chave_tipo = 'vitalicio' THEN 'vitalicio'
                  WHEN u.chave_expira_em IS NOT NULL AND u.chave_expira_em <= now() THEN 'expirada'
                  ELSE 'ativa'
                END AS status,
                COUNT(*) OVER() AS total
         FROM usuarios u
         ${where}
         ORDER BY u.criado_em DESC
         LIMIT $1 OFFSET $2`,
        params,
      );

      const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
      return res.json({
        rows: r.rows.map(({ total: _t, ...rest }) => rest),
        total,
      });
    } catch (err) {
      console.error("Erro ao listar licenças:", err);
      return res.status(500).json({ error: "Erro interno ao listar licenças" });
    }
  });

  // GET /admin/licencas/:id - Obter detalhe individual da licença + telemetria agregada
  router.get("/licencas/:id", async (req, res) => {
    const { id } = req.params;
    try {
      const userRes = await db.query(
        `SELECT u.id, u.nome_utilizador, u.discord_id, u.hwid, u.chave, u.chave_tipo,
                u.chave_expira_em AS expira_em, u.role, u.bloqueado, u.criado_em,
                CASE
                  WHEN u.chave_tipo = 'vitalicio' THEN 'vitalicio'
                  WHEN u.chave_expira_em IS NOT NULL AND u.chave_expira_em <= now() THEN 'expirada'
                  ELSE 'ativa'
                END AS status
         FROM usuarios u
         WHERE u.id = $1
         LIMIT 1`,
        [id],
      );

      if (userRes.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      const user = userRes.rows[0];

      // Métricas de sessões e uso do bot pelo utilizador
      const statsRes = await db.query(
        `SELECT
          COUNT(s.id)::int AS total_sessoes,
          COUNT(s.id) FILTER (
            WHERE s.fim_em IS NULL AND NOT EXISTS (
              SELECT 1 FROM session_events se
              WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
            )
            AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) >= now() - INTERVAL '2 minutes'
          )::int AS sessoes_ativas,
          MAX(s.inicio_em) AS ultima_sessao_em,
          COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(s.fim_em, now()) - s.inicio_em)::int), 0)::int AS tempo_total_segundos
         FROM sessoes s
         WHERE s.id_utilizador = $1`,
        [id],
      );

      const stats = statsRes.rows[0] || {
        total_sessoes: 0,
        sessoes_ativas: 0,
        ultima_sessao_em: null,
        tempo_total_segundos: 0,
      };

      return res.json({
        ...user,
        stats,
      });
    } catch (err) {
      console.error("Erro ao obter detalhe da licença:", err);
      return res.status(500).json({ error: "Erro interno ao obter detalhes da licença" });
    }
  });

  // GET /admin/licencas/:id/sessoes - Histórico recente de sessões desta licença
  router.get("/licencas/:id/sessoes", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(
        `SELECT s.id, s.inicio_em, s.fim_em, s.hwid, s.servidor,
                COALESCE(
                  NULLIF(s.janela_processo, 'Desconhecida'),
                  (SELECT se.meta->>'window' FROM session_events se WHERE se.session_id = s.id AND se.tipo = 'BOT_START' AND se.meta->>'window' IS NOT NULL AND se.meta->>'window' != '' LIMIT 1),
                  'FiveM'
                ) AS janela_processo,
                EXTRACT(EPOCH FROM COALESCE(s.fim_em, GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em)) - s.inicio_em)::int AS duracao_segundos,
                CASE
                  WHEN s.fim_em IS NOT NULL THEN 'concluida'
                  WHEN EXISTS (
                    SELECT 1 FROM session_events se
                    WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
                  ) THEN 'concluida'
                  WHEN GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes' THEN 'concluida'
                  ELSE 'ativa'
                END AS estado,
                (EXISTS (
                  SELECT 1 FROM session_events se
                  WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR')
                ) OR (
                  s.fim_em IS NULL AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes'
                )) AS tem_erro,
                (
                  SELECT COALESCE(
                    (SELECT NULLIF((se.meta->>'actions_done')::int, 0) FROM session_events se WHERE se.session_id = s.id AND se.tipo IN ('GOAL_REACHED', 'BOT_STOP') AND se.meta->>'actions_done' IS NOT NULL ORDER BY se.ts DESC LIMIT 1),
                    (
                      SELECT GREATEST(
                        0,
                        (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts ASC LIMIT 1)
                        -
                        (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                      )
                    )
                  )
                ) AS acoes_recolhidas,
                (
                  SELECT COALESCE(
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'GOAL_REACHED' ORDER BY ts DESC LIMIT 1),
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                  )
                ) AS acoes_restantes
         FROM sessoes s
         WHERE s.id_utilizador = $1
         ORDER BY s.inicio_em DESC
         LIMIT 20`,
        [id],
      );
      return res.json(r.rows);
    } catch (err) {
      console.error("Erro ao obter sessões da licença:", err);
      return res.status(500).json({ error: "Erro interno ao carregar sessões" });
    }
  });

  // POST /admin/licencas - Criar licença
  router.post("/licencas", async (req, res) => {
    const { nome_utilizador, tipo = "vitalicio", discord_id } = req.body;
    if (!nome_utilizador || typeof nome_utilizador !== "string" || !nome_utilizador.trim())
      return res.status(400).json({ error: "nome_utilizador é obrigatório" });

    const { randomBytes: rb } = await import("node:crypto");
    const chave = rb(24).toString("base64url");

    let expira_em = null;
    if (tipo === "uma_semana") expira_em = new Date(Date.now() + 7 * 86400000);
    if (tipo === "um_mes") expira_em = new Date(Date.now() + 30 * 86400000);

    const cleanDiscordId = discord_id && typeof discord_id === "string" && discord_id.trim() ? discord_id.trim() : null;
    const id = cleanDiscordId || `manual-${Date.now()}`;

    try {
      await db.query(
        `INSERT INTO usuarios (id, nome_utilizador, chave, chave_tipo, chave_expira_em, discord_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, nome_utilizador.trim(), chave, tipo, expira_em, cleanDiscordId],
      );

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "CRIAR_LICENCA", JSON.stringify({ nome_utilizador, tipo, expira_em, discord_id: cleanDiscordId })],
        );
      } catch (_) {}

      // Se fornecido Discord ID, enviar DM com a chave
      let dmResult = { success: false };
      if (cleanDiscordId) {
        dmResult = await sendLicenseKeyDM(cleanDiscordId, {
          chave,
          nome: nome_utilizador.trim(),
          tipo,
          expiraEm: expira_em,
        });
      }

      return res.status(201).json({
        id,
        chave,
        tipo,
        expira_em,
        nome_utilizador: nome_utilizador.trim(),
        discord_id: cleanDiscordId,
        dm_enviada: Boolean(dmResult?.success),
        dm_erro: dmResult?.error || null,
      });
    } catch (err) {
      if (err.code === "23505")
        return res.status(409).json({
          error: "Já existe uma licença registada com este Discord ID ou chave. Para emitir uma nova licença a este utilizador, apague a licença anterior primeiro.",
        });
      return res.status(500).json({ error: "Erro interno ao criar licença" });
    }
  });

  // PATCH /admin/licencas/:id - Atualizar dados da licença (todas as colunas suportadas)
  router.patch("/licencas/:id", async (req, res) => {
    const { id } = req.params;
    const { nome_utilizador, discord_id, chave_tipo, expira_em, hwid, bloqueado, role } = req.body;

    const updates = [];
    const params = [id];

    if (nome_utilizador !== undefined) {
      if (typeof nome_utilizador !== "string" || nome_utilizador.trim().length < 2) {
        return res.status(400).json({ error: "nome_utilizador deve ter pelo menos 2 caracteres" });
      }
      params.push(nome_utilizador.trim());
      updates.push(`nome_utilizador = $${params.length}`);
    }

    if (discord_id !== undefined) {
      const cleanDisc = discord_id && typeof discord_id === "string" && discord_id.trim() ? discord_id.trim() : null;
      params.push(cleanDisc);
      updates.push(`discord_id = $${params.length}`);
    }

    if (chave_tipo !== undefined) {
      params.push(chave_tipo);
      updates.push(`chave_tipo = $${params.length}`);
    }

    if (expira_em !== undefined) {
      let parsedDate = null;
      if (expira_em) {
        parsedDate = new Date(expira_em);
        if (isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: "Data expira_em inválida" });
        }
      }
      params.push(parsedDate);
      updates.push(`chave_expira_em = $${params.length}`);
    }

    if (hwid !== undefined) {
      const cleanHwid = hwid && typeof hwid === "string" && hwid.trim() ? hwid.trim() : null;
      params.push(cleanHwid);
      updates.push(`hwid = $${params.length}`);
    }

    if (bloqueado !== undefined) {
      params.push(Boolean(bloqueado));
      updates.push(`bloqueado = $${params.length}`);
    }

    if (role !== undefined) {
      if (role !== "cliente" && role !== "admin") {
        return res.status(400).json({ error: "role inválido (cliente ou admin)" });
      }
      params.push(role);
      updates.push(`role = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: "Nenhum campo fornecido para atualização" });
    }

    try {
      const r = await db.query(
        `UPDATE usuarios SET ${updates.join(", ")}, atualizado_em = now() WHERE id = $1
         RETURNING id, nome_utilizador, discord_id, hwid, chave, chave_tipo, chave_expira_em AS expira_em, bloqueado, role, criado_em`,
        params,
      );

      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "EDITAR_LICENCA", JSON.stringify(req.body)],
        );
      } catch (_) {}

      return res.json(r.rows[0]);
    } catch (err) {
      console.error("Erro ao atualizar licença:", err);
      return res.status(500).json({ error: "Erro interno ao atualizar licença" });
    }
  });

  // GET /admin/seguranca/incidentes - Listar tentativas de acesso suspeitas / HWID divergente
  router.get("/seguranca/incidentes", async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    try {
      const r = await db.query(
        `SELECT i.id, i.tipo, i.id_utilizador, u.nome_utilizador, u.discord_id, i.chave,
                i.hwid_registado, i.hwid_tentativa, i.detalhes, i.ts,
                COUNT(*) OVER() AS total
         FROM incidentes_seguranca i
         LEFT JOIN usuarios u ON u.id = i.id_utilizador
         ORDER BY i.ts DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      );
      const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
      return res.json({
        rows: r.rows.map(({ total: _t, ...rest }) => rest),
        total,
      });
    } catch (err) {
      console.error("Erro ao listar incidentes de seguranca:", err);
      return res.status(500).json({ error: "Erro interno ao listar incidentes de seguranca" });
    }
  });

  // PATCH /admin/licencas/:id/renovar - Renovação inteligente de licença
  router.patch("/licencas/:id/renovar", async (req, res) => {
    const { id } = req.params;
    const { tipo = "um_mes", extender = true, expira_em: customExpiraEm } = req.body;

    try {
      // 1. Procurar licença atual
      const userRes = await db.query(
        `SELECT id, chave_tipo, chave_expira_em AS expira_em FROM usuarios WHERE id = $1 LIMIT 1`,
        [id],
      );
      if (userRes.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      const user = userRes.rows[0];
      let novoExpiraEm = null;

      if (tipo === "vitalicio") {
        novoExpiraEm = null;
      } else if (tipo === "custom" && customExpiraEm) {
        novoExpiraEm = new Date(customExpiraEm);
        if (isNaN(novoExpiraEm.getTime())) {
          return res.status(400).json({ error: "Data personalizada inválida" });
        }
      } else {
        const duracaoMs = tipo === "uma_semana" ? 7 * 86400000 : 30 * 86400000;
        const now = Date.now();

        // Se extender=true e a licença atual ainda for válida no futuro, soma à data restante
        let baseTime = now;
        if (extender && user.expira_em) {
          const currentExp = new Date(user.expira_em).getTime();
          if (currentExp > now) {
            baseTime = currentExp;
          }
        }
        novoExpiraEm = new Date(baseTime + duracaoMs);
      }

      await db.query(
        `UPDATE usuarios SET chave_tipo = $1, chave_expira_em = $2 WHERE id = $3`,
        [tipo, novoExpiraEm, id],
      );

      // Invalida refresh tokens antigos para forçar atualização no próximo refresh/verificação
      await db.query(
        `UPDATE tokens_refresh SET revogado_em = now() WHERE id_sujeito = $1 AND revogado_em IS NULL`,
        [id],
      );

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "RENOVAR_LICENCA", JSON.stringify({ tipo, expira_em: novoExpiraEm, extender })],
        );
      } catch (_) {}

      return res.json({ ok: true, tipo, expira_em: novoExpiraEm });
    } catch (err) {
      console.error("Erro ao renovar licença:", err);
      return res.status(500).json({ error: "Erro interno ao renovar licença" });
    }
  });

  // PATCH /admin/licencas/:id/reset-hwid - Remove HWID (permite vincular novo PC)
  router.patch("/licencas/:id/reset-hwid", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(`UPDATE usuarios SET hwid = NULL WHERE id = $1 RETURNING id, nome_utilizador`, [id]);
      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "RESET_HWID", "{}"],
        );
      } catch (_) {}

      return res.json({ ok: true });
    } catch (err) {
      console.error("Erro ao resetar HWID:", err);
      return res.status(500).json({ error: "Erro interno ao resetar HWID" });
    }
  });

  // POST /admin/licencas/:id/regenerar-chave - Gera uma nova chave criptográfica segura para o utilizador e envia por DM se aplicável
  router.post("/licencas/:id/regenerar-chave", async (req, res) => {
    const { id } = req.params;
    try {
      const { randomBytes: rb } = await import("node:crypto");
      const novaChave = rb(24).toString("base64url");

      const r = await db.query(
        `UPDATE usuarios SET chave = $1, hwid = NULL WHERE id = $2 RETURNING id, nome_utilizador, chave, discord_id, chave_tipo, chave_expira_em`,
        [novaChave, id],
      );

      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      const userRow = r.rows[0];

      // Revogar tokens e sessões ativas com a chave antiga
      await db.query(
        `UPDATE tokens_refresh SET revogado_em = now() WHERE id_sujeito = $1 AND revogado_em IS NULL`,
        [id],
      );
      await db.query(
        `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
        [id],
      );

      let dmEnviada = false;
      let dmErro = null;
      if (userRow.discord_id) {
        const dmRes = await sendLicenseKeyDM(userRow.discord_id, {
          chave: novaChave,
          nome: userRow.nome_utilizador,
          tipo: userRow.chave_tipo,
          expiraEm: userRow.chave_expira_em,
        });
        dmEnviada = Boolean(dmRes?.success);
        dmErro = dmRes?.error || null;
      }

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "REGENERAR_CHAVE", JSON.stringify({ novaChave: `${novaChave.slice(0, 6)}...`, dm_enviada: dmEnviada })],
        );
      } catch (_) {}

      return res.json({ ok: true, chave: novaChave, dm_enviada: dmEnviada, dm_erro: dmErro });
    } catch (err) {
      console.error("Erro ao regenerar chave:", err);
      return res.status(500).json({ error: "Erro interno ao regenerar chave" });
    }
  });

  // POST /admin/licencas/:id/revogar - Revogação de licença (expira agora, anula HWID, revoga tokens, expulsa sessões mantendo o registo)
  router.post("/licencas/:id/revogar", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(
        `UPDATE usuarios
         SET hwid = NULL, chave_expira_em = now() - interval '1 second'
         WHERE id = $1
         RETURNING id, nome_utilizador`,
        [id],
      );

      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      // Invalidação imediata de todos os refresh tokens
      await db.query(
        `UPDATE tokens_refresh SET revogado_em = now() WHERE id_sujeito = $1 AND revogado_em IS NULL`,
        [id],
      );

      // Encerramento imediato de sessões ativas deste utilizador
      await db.query(
        `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
        [id],
      );

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "REVOGAR_LICENCA", "{}"],
        );
      } catch (_) {}

      return res.json({ ok: true, revogado: true, expulso: true });
    } catch (err) {
      console.error("Erro ao revogar licença:", err);
      return res.status(500).json({ error: "Erro interno ao revogar licença" });
    }
  });

  // DELETE /admin/licencas/:id - Apagar licença permanentemente da base de dados (liberta o Discord ID e a chave para novas licenças)
  router.delete("/licencas/:id", async (req, res) => {
    const { id } = req.params;
    const { apenas_revogar } = req.query;

    if (apenas_revogar === "true") {
      try {
        const r = await db.query(
          `UPDATE usuarios
           SET hwid = NULL, chave_expira_em = now() - interval '1 second'
           WHERE id = $1
           RETURNING id, nome_utilizador`,
          [id],
        );

        if (r.rowCount === 0) {
          return res.status(404).json({ error: "Licença não encontrada" });
        }

        await db.query(
          `UPDATE tokens_refresh SET revogado_em = now() WHERE id_sujeito = $1 AND revogado_em IS NULL`,
          [id],
        );
        await db.query(
          `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
          [id],
        );

        try {
          await db.query(
            `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
             VALUES ($1, $2, $3, $4)`,
            [id, "admin-web", "REVOGAR_LICENCA", "{}"],
          );
        } catch (_) {}

        return res.json({ ok: true, revogado: true, expulso: true });
      } catch (err) {
        console.error("Erro ao revogar licença:", err);
        return res.status(500).json({ error: "Erro interno ao revogar licença" });
      }
    }

    try {
      // 1. Procurar utilizador existente para auditoria
      const userRes = await db.query(
        `SELECT id, nome_utilizador, discord_id, chave FROM usuarios WHERE id = $1 LIMIT 1`,
        [id],
      );

      if (userRes.rowCount === 0) {
        return res.status(404).json({ error: "Licença não encontrada" });
      }

      const user = userRes.rows[0];

      // 2. Limpar tokens de refresh do utilizador
      await db.query(`DELETE FROM tokens_refresh WHERE id_sujeito = $1`, [id]);

      // 3. Apagar utilizador da base de dados (sessoes sofrem CASCADE; incidentes passam a SET NULL)
      await db.query(`DELETE FROM usuarios WHERE id = $1`, [id]);

      // 4. Registar auditoria de eliminação definitiva
      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, $2, $3, $4)`,
          [id, "admin-web", "APAGAR_LICENCA", JSON.stringify({ nome_utilizador: user.nome_utilizador, discord_id: user.discord_id })],
        );
      } catch (_) {}

      return res.json({ ok: true, apagado: true, id, nome_utilizador: user.nome_utilizador });
    } catch (err) {
      console.error("Erro ao apagar licença:", err);
      return res.status(500).json({ error: "Erro interno ao apagar licença" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SERVIDORES GTA
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/servidores - Listar servidores com modelos
  router.get("/servidores", async (req, res) => {
    const r = await db.query(`
      SELECT s.id, s.name, s.logo_url, s.ativo, s.criado_em,
             json_agg(
               json_build_object(
                 'id', b.id,
                 'version', b.version,
                 'filename', b.filename,
                 'sha256', b.sha256,
                 'size_bytes', b.size_bytes,
                 'is_latest', b.is_latest,
                 'criado_em', b.criado_em
               ) ORDER BY b.criado_em DESC
             ) FILTER (WHERE b.id IS NOT NULL) AS modelos
      FROM gta_servers s
      LEFT JOIN server_bots b ON s.id = b.server_id
      GROUP BY s.id
      ORDER BY s.name
    `);
    return res.json(r.rows);
  });

  // POST /admin/upload/logo - Upload direto de imagem para logótipo do servidor
  router.post("/upload/logo", async (req, res) => {
    try {
      const { data, filename } = req.body;
      if (!data)
        return res
          .status(400)
          .json({ error: "Campo 'data' (base64) é obrigatório" });

      const logosDir = join(UPLOADS_DIR, "logos");
      mkdirSync(logosDir, { recursive: true });

      // Detectar base64 Data URL (ex: data:image/png;base64,...)
      const match = data.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      let buffer;
      let ext = "png";

      if (match) {
        ext = match[1].toLowerCase();
        if (ext === "jpeg") ext = "jpg";
        if (ext === "svg+xml") ext = "svg";
        buffer = Buffer.from(match[2], "base64");
      } else {
        buffer = Buffer.from(data, "base64");
        if (filename && extname(filename)) {
          ext = extname(filename).replace(".", "").toLowerCase();
        }
      }

      if (buffer.length === 0) {
        return res.status(400).json({ error: "Ficheiro de imagem vazio" });
      }

      if (buffer.length > 5 * 1024 * 1024) {
        return res.status(400).json({ error: "A imagem não pode exceder 5MB" });
      }

      const safeFilename = `logo-${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
      const filePath = join(logosDir, safeFilename);
      writeFileSync(filePath, buffer);

      const publicUrl = `/uploads/logos/${safeFilename}`;
      return res
        .status(201)
        .json({
          url: publicUrl,
          filename: safeFilename,
          size_bytes: buffer.length,
        });
    } catch (err) {
      console.error("Logo upload error:", err);
      return res
        .status(500)
        .json({ error: "Falha ao gravar ficheiro de logótipo" });
    }
  });

  // POST /admin/servidores - Criar servidor
  router.post("/servidores", async (req, res) => {
    const { id, name, logo_url, ativo = true } = req.body;
    if (!id || !name)
      return res.status(400).json({ error: "id e name são obrigatórios" });

    try {
      await db.query(
        `INSERT INTO gta_servers (id, name, logo_url, ativo) VALUES ($1, $2, $3, $4)`,
        [
          id.toLowerCase().trim(),
          name.trim(),
          logo_url ?? null,
          Boolean(ativo),
        ],
      );
      return res
        .status(201)
        .json({
          id: id.toLowerCase().trim(),
          name: name.trim(),
          logo_url,
          ativo: Boolean(ativo),
        });
    } catch (err) {
      if (err.code === "23505")
        return res.status(409).json({ error: "Servidor já existe" });
      return res.status(500).json({ error: "Erro interno" });
    }
  });

  // PATCH /admin/servidores/:id - Atualizar dados do servidor (nome, logo, estado, ocr_config)
  router.patch("/servidores/:id", async (req, res) => {
    const { id } = req.params;
    const { name, logo_url, ativo, ocr_config } = req.body;

    const updates = [];
    const params = [id];

    if (name !== undefined) {
      params.push(name.trim());
      updates.push(`name = $${params.length}`);
    }
    if (logo_url !== undefined) {
      params.push(logo_url ? logo_url.trim() : null);
      updates.push(`logo_url = $${params.length}`);
    }
    if (ativo !== undefined) {
      params.push(Boolean(ativo));
      updates.push(`ativo = $${params.length}`);
    }
    if (ocr_config !== undefined) {
      // Aceita objeto JS diretamente (pg serializa JSONB automaticamente) ou null para limpar
      params.push(ocr_config !== null ? ocr_config : null);
      updates.push(`ocr_config = $${params.length}`);
    }

    if (updates.length === 0) {
      return res
        .status(400)
        .json({ error: "Nenhum campo fornecido para atualização" });
    }

    try {
      const r = await db.query(
        `UPDATE gta_servers SET ${updates.join(", ")} WHERE id = $1 RETURNING id, name, logo_url, ativo, ocr_config`,
        params,
      );
      if (r.rowCount === 0)
        return res.status(404).json({ error: "Servidor não encontrado" });
      return res.json(r.rows[0]);
    } catch (err) {
      console.error("Server patch error:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao atualizar servidor" });
    }
  });

  // DELETE /admin/servidores/:id - Desativar ou eliminar permanentemente servidor
  router.delete("/servidores/:id", async (req, res) => {
    const { id } = req.params;
    const { permanent } = req.query;

    try {
      if (permanent === "true") {
        const bots = await db.query(
          `SELECT filename FROM server_bots WHERE server_id = $1`,
          [id],
        );
        for (const b of bots.rows) {
          try {
            unlinkSync(join(MODELS_DIR, id, b.filename));
          } catch (_) {}
        }
        await db.query(`DELETE FROM gta_servers WHERE id = $1`, [id]);
        return res.json({ ok: true, permanent: true });
      } else {
        await db.query(`UPDATE gta_servers SET ativo = FALSE WHERE id = $1`, [
          id,
        ]);
        return res.json({ ok: true, ativo: false });
      }
    } catch (err) {
      return res.status(500).json({ error: "Erro ao remover servidor" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // UPLOAD DE MODELOS (.onnx / .pt)
  // ══════════════════════════════════════════════════════════════════════════

  // POST /admin/servidores/:serverId/modelos/upload
  // Recebe o ficheiro .onnx (preferencial) ou .pt em raw body, encripta e guarda no volume.
  router.post("/servidores/:serverId/modelos/upload", async (req, res) => {
    const { serverId } = req.params;
    const { version } = req.query;

    if (!version)
      return res.status(400).json({ error: "?version= é obrigatório" });

    // Validar servidor existe
    const srvRes = await db.query(
      `SELECT id FROM gta_servers WHERE id = $1 LIMIT 1`,
      [serverId],
    );
    if (srvRes.rowCount === 0)
      return res.status(404).json({ error: "Servidor não encontrado" });

    try {
      // Obter buffer dos pesos (req.body populado por express.raw ou stream)
      let plainBuffer;
      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        plainBuffer = req.body;
      } else if (req.body instanceof Uint8Array && req.body.length > 0) {
        plainBuffer = Buffer.from(req.body);
      } else {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        plainBuffer = Buffer.concat(chunks);
      }

      if (!plainBuffer || plainBuffer.length === 0)
        return res.status(400).json({ error: "Ficheiro vazio" });

      // Encriptar para armazenamento (chave mestra derivada do JWT_SECRET)
      const encryptedBuffer = encryptForStorage(plainBuffer);

      // SHA256 do ficheiro encriptado (verificação de integridade futura)
      const sha256 = createHash("sha256").update(encryptedBuffer).digest("hex");

      // Gravar no volume
      const serverDir = join(MODELS_DIR, serverId);
      mkdirSync(serverDir, { recursive: true });

      const filename = `model-${version}-${Date.now()}.enc`;
      const filePath = join(serverDir, filename);
      writeFileSync(filePath, encryptedBuffer);

      // Actualizar DB - remover is_latest de versões anteriores
      await db.query(
        `UPDATE server_bots SET is_latest = FALSE WHERE server_id = $1`,
        [serverId],
      );
      const r = await db.query(
        `INSERT INTO server_bots (server_id, version, filename, sha256, size_bytes, is_latest)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id`,
        [serverId, version, filename, sha256, encryptedBuffer.length],
      );

      return res.status(201).json({
        id: r.rows[0].id,
        version,
        filename,
        sha256,
        size_bytes: encryptedBuffer.length,
        is_latest: true,
      });
    } catch (err) {
      console.error("Model upload error:", err);
      return res.status(500).json({ error: "Falha ao processar upload" });
    }
  });

  // DELETE /admin/servidores/:serverId/modelos/:modelId - Apagar modelo
  router.delete("/servidores/:serverId/modelos/:modelId", async (req, res) => {
    const r = await db.query(
      `DELETE FROM server_bots WHERE id = $1 AND server_id = $2 RETURNING filename`,
      [req.params.modelId, req.params.serverId],
    );
    if (r.rowCount === 0)
      return res.status(404).json({ error: "Modelo não encontrado" });

    const filename = r.rows[0].filename;
    const filePath = join(MODELS_DIR, req.params.serverId, filename);
    try {
      unlinkSync(filePath);
    } catch (_) {
      /* ignora se ficheiro já não existe */
    }

    return res.json({ ok: true });
  });

  // GET /admin/servidores/:serverId/modelos/:modelId/download - Descarregar modelo desencriptado (.onnx ou .pt)
  router.get("/servidores/:serverId/modelos/:modelId/download", async (req, res) => {
    const { serverId, modelId } = req.params;

    try {
      const r = await db.query(
        `SELECT sb.id, sb.version, sb.filename, sb.sha256, s.name
         FROM server_bots sb
         JOIN gta_servers s ON s.id = sb.server_id
         WHERE sb.id = $1 AND sb.server_id = $2
         LIMIT 1`,
        [modelId, serverId],
      );

      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Modelo não encontrado" });
      }

      const { version, filename, name } = r.rows[0];
      const filePath = join(MODELS_DIR, serverId, filename);

      if (!existsSync(filePath)) {
        return res.status(404).json({ error: "Ficheiro binário não encontrado no armazenamento" });
      }

      const encryptedBuffer = readFileSync(filePath);
      const decryptedBuffer = decryptFromStorage(encryptedBuffer);

      // Deteção inteligente de formato:
      // - PyTorch (.pt): ficheiro zip começa com b"PK\x03\x04"
      // - ONNX (.onnx): binário de inferência
      const isPyTorch =
        decryptedBuffer.length >= 4 &&
        decryptedBuffer[0] === 0x50 &&
        decryptedBuffer[1] === 0x4b &&
        decryptedBuffer[2] === 0x03 &&
        decryptedBuffer[3] === 0x04;

      const ext = isPyTorch ? "pt" : "onnx";
      const cleanServerName = (name || serverId)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "_");
      const downloadFilename = `${cleanServerName}-v${version}.${ext}`;

      res.setHeader("Content-Disposition", `attachment; filename="${downloadFilename}"`);
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Length", decryptedBuffer.length);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      return res.send(decryptedBuffer);
    } catch (err) {
      console.error("Erro ao descarregar modelo:", err);
      return res.status(500).json({ error: "Falha ao desencriptar e descarregar modelo" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SESSÕES ATIVAS (Dashboard)
  // ══════════════════════════════════════════════════════════════════════════

  let lastAutoCloseSessoes = 0;
  async function autoCloseStaleSessions() {
    const now = Date.now();
    if (now - lastAutoCloseSessoes < 60_000) return;
    lastAutoCloseSessoes = now;
    try {
      await db.query(
        `UPDATE sessoes s
         SET fim_em = COALESCE(
           (SELECT COALESCE(se.received_at,se.ts) FROM session_events se WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP') ORDER BY se.ts DESC LIMIT 1),
           now()
         )
         WHERE s.fim_em IS NULL AND EXISTS (
           SELECT 1 FROM session_events se
           WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
         )`
      );
      await db.query(
        `UPDATE sessoes s
         SET fim_em = GREATEST(s.web_seen,
           (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id),
           s.inicio_em
         )
         WHERE s.fim_em IS NULL
           AND (s.web_seen IS NULL OR s.web_seen < now() - INTERVAL '2 minutes')
           AND COALESCE(
             (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id),
             s.inicio_em
           ) < now() - INTERVAL '2 minutes'`
      );
    } catch (_) {}
  }

  router.get("/sessoes", async (req, res) => {
    const { limit = 50, offset = 0, ativas_only, q } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    // Executa manutenção de sessões órfãs em background sem bloquear o pedido
    void autoCloseStaleSessions();

    const conditions = [];
    const filterParams = [];

    if (ativas_only === "true") {
      conditions.push(`s.fim_em IS NULL 
           AND NOT EXISTS (
             SELECT 1 FROM session_events se
             WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
           )
           AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) >= now() - INTERVAL '2 minutes'`);
    }

    if (q && typeof q === "string" && q.trim()) {
      filterParams.push(`%${q.trim()}%`);
      const qIdx = filterParams.length;
      conditions.push(`(u.nome_utilizador ILIKE $${qIdx} OR s.servidor ILIKE $${qIdx} OR s.hwid ILIKE $${qIdx} OR s.id::text ILIKE $${qIdx} OR s.janela_processo ILIKE $${qIdx})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Para a query com LIMIT e OFFSET, os dois primeiros parâmetros são lim e off
    const queryConditions = conditions.map((cond) => {
      // Ajusta índices de $1..$N para $3..$(N+2)
      return cond.replace(/\$(\d+)/g, (_, idx) => `$${parseInt(idx, 10) + 2}`);
    });
    const queryWhere = queryConditions.length > 0 ? `WHERE ${queryConditions.join(" AND ")}` : "";
    const rowParams = [lim, off, ...filterParams];

    try {
      const [rowsRes, countRes] = await Promise.all([
        db.query(
          `SELECT s.id, s.inicio_em, s.fim_em, s.hwid, s.servidor, s.configuracao, s.terminal_reason,
                  COALESCE(
                    NULLIF(s.janela_processo, 'Desconhecida'),
                    (SELECT se.meta->>'window' FROM session_events se WHERE se.session_id = s.id AND se.tipo = 'BOT_START' AND se.meta->>'window' IS NOT NULL AND se.meta->>'window' != '' LIMIT 1),
                    'FiveM'
                  ) AS janela_processo,
                  u.nome_utilizador, u.id AS utilizador_id,
                  EXTRACT(EPOCH FROM COALESCE(s.fim_em, GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em)) - s.inicio_em)::int AS duracao_segundos,
                  CASE 
                    WHEN s.fim_em IS NOT NULL THEN 'concluida'
                    WHEN EXISTS (
                      SELECT 1 FROM session_events se
                      WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
                    ) THEN 'concluida'
                    WHEN GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes' THEN 'concluida'
                    ELSE 'ativa' 
                  END AS estado,
                  (EXISTS (
                    SELECT 1 FROM session_events se
                    WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR')
                  ) OR (
                    s.fim_em IS NULL AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes'
                  )) AS tem_erro,
                  (
                    SELECT COALESCE(
                      (SELECT NULLIF((se.meta->>'actions_done')::int, 0) FROM session_events se WHERE se.session_id = s.id AND se.tipo IN ('GOAL_REACHED', 'BOT_STOP') AND se.meta->>'actions_done' IS NOT NULL ORDER BY se.ts DESC LIMIT 1),
                      (
                        SELECT GREATEST(
                          0,
                          (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts ASC LIMIT 1)
                          -
                          (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                        )
                      )
                    )
                  ) AS acoes_recolhidas,
                  (
                    SELECT COALESCE(
                      (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'GOAL_REACHED' ORDER BY ts DESC LIMIT 1),
                      (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                    )
                  ) AS acoes_restantes
           FROM sessoes s
           JOIN usuarios u ON s.id_utilizador = u.id
           ${queryWhere}
           ORDER BY s.inicio_em DESC
           LIMIT $1 OFFSET $2`,
          rowParams,
        ),
        db.query(
          `SELECT COUNT(*)::int AS total
           FROM sessoes s
           JOIN usuarios u ON s.id_utilizador = u.id
           ${whereClause}`,
          filterParams,
        ),
      ]);

      const total = countRes.rows[0]?.total ?? 0;
      return res.json({
        rows: rowsRes.rows,
        total,
      });
    } catch (err) {
      console.error("Erro ao listar sessões admin:", err);
      return res.status(500).json({ error: "Erro interno ao listar sessões" });
    }
  });

  // GET /admin/sessoes/atividade - Dados agregados históricos para o gráfico de atividade
  router.get(["/sessoes/atividade", "/atividade"], async (req, res) => {
    const range = req.query.range === "30d" ? "30d" : req.query.range === "7d" ? "7d" : "24h";

    let truncUnit = "hour";
    let stepInterval = "1 hour";
    let startInterval = "23 hours";
    let dateFormat = "HH24:00";

    if (range === "7d") {
      truncUnit = "day";
      stepInterval = "1 day";
      startInterval = "6 days";
      dateFormat = "DD/MM";
    } else if (range === "30d") {
      truncUnit = "day";
      stepInterval = "1 day";
      startInterval = "29 days";
      dateFormat = "DD/MM";
    }

    try {
      const q = `
        WITH time_buckets AS (
          SELECT generate_series(
            date_trunc('${truncUnit}', NOW() - INTERVAL '${startInterval}'),
            date_trunc('${truncUnit}', NOW()),
            INTERVAL '${stepInterval}'
          ) AS bucket
        )
        SELECT
          to_char(b.bucket, '${dateFormat}') AS date,
          COUNT(s.id)::int AS sessoes,
          COUNT(s.id) FILTER (WHERE s.fim_em IS NOT NULL OR EXISTS (SELECT 1 FROM session_events se WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')) OR GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes')::int AS concluidas,
          COUNT(s.id) FILTER (
            WHERE s.fim_em IS NULL 
            AND NOT EXISTS (SELECT 1 FROM session_events se WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP'))
            AND GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) >= now() - INTERVAL '2 minutes'
          )::int AS ativas
        FROM time_buckets b
        LEFT JOIN sessoes s ON date_trunc('${truncUnit}', s.inicio_em) = b.bucket
        GROUP BY b.bucket
        ORDER BY b.bucket ASC
      `;
      const r = await db.query(q);
      const rows = r.rows.map((row) => ({
        date: row.date,
        sessoes: row.sessoes,
        concluidas: row.concluidas,
        conexoes: row.concluidas,
        ativas: row.ativas,
      }));
      return res.json(rows);
    } catch (err) {
      console.error("Erro ao obter atividade de sessoes:", err);
      return res.status(500).json({ error: "Erro ao obter atividade de sessões" });
    }
  });

  // POST /admin/sessoes/:id/parar - Parar sessão ativa imediatamente a partir do Admin
  router.post("/sessoes/:id/parar", async (req, res) => {
    const { id } = req.params;
    const execute_action = Boolean(req.body?.execute_action);
    try {
      const sessaoRes = await db.query(
        `SELECT id, id_utilizador, fim_em, configuracao FROM sessoes WHERE id = $1 LIMIT 1`,
        [id],
      );
      if (sessaoRes.rowCount === 0) {
        return res.status(404).json({ error: "Sessão não encontrada" });
      }

      const agora = new Date();
      await db.query(
        `UPDATE sessoes SET fim_em = COALESCE(fim_em, $1) WHERE id = $2`,
        [agora, id],
      );

      const reason = execute_action
        ? "Sessão interrompida remotamente pelo Administrador (com execução de ação final)"
        : "Sessão interrompida remotamente pelo Administrador";

      await db.query(
        `INSERT INTO session_events (session_id, tipo, meta, ts)
         VALUES ($1, 'ADMIN_STOP', $2, $3)`,
        [
          id,
          JSON.stringify({
            reason,
            stopped_by: "admin-web",
            execute_action,
            timestamp: agora.toISOString(),
          }),
          agora,
        ],
      );

      try {
        await db.query(
          `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
           VALUES ($1, 'admin-web', 'PARAR_SESSAO', $2)`,
          [sessaoRes.rows[0].id_utilizador, JSON.stringify({ session_id: id, execute_action })],
        );
      } catch (_) {}

      // Notificar imediatamente o cliente conectado via SSE (< 10ms)
      const dispatched = sessionEventsBus.dispatchSessionCommand(id, {
        type: "ADMIN_STOP",
        reason,
        execute_action,
        stopped_by: "admin-web",
        timestamp: agora.toISOString(),
      });

      return res.json({
        ok: true,
        id,
        execute_action,
        dispatched_realtime: dispatched,
        message: execute_action
          ? "Sessão parada e comando de ação final enviado ao cliente com sucesso"
          : "Sessão parada com sucesso",
      });
    } catch (err) {
      console.error("Erro ao parar sessão pelo admin:", err);
      return res.status(500).json({ error: "Erro interno ao parar sessão" });
    }
  });

  // POST /admin/sessoes/:id/screenshot - Solicitar captura de ecrã remota ao cliente em tempo real
  router.post("/sessoes/:id/screenshot", (req, res, next) => {
    if (req.panelSession) {
      return next();
    }
    return requireRole("admin")(req, res, next);
  }, async (req, res) => {
    const { id } = req.params;
    res.set("Cache-Control", "no-store");
    const requestId = randomUUID();
    const deadline = Date.now() + SCREENSHOT_TIMEOUT_MS;
    // O prazo começa antes da primeira consulta. Uma consulta atrasada nunca
    // deve provocar um pedido ao cliente depois de o operador ter desistido.
    let timer;
    let onClose;
    const stop = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Prazo esgotado", { cause: "timeout" })), SCREENSHOT_TIMEOUT_MS);
      onClose = () => reject(new Error("Pedido interrompido", { cause: "closed" }));
      res.once("close", onClose);
    });
    try {
      const sessaoRes = await Promise.race([stop, db.query(
        `SELECT id, id_utilizador, fim_em FROM sessoes WHERE id = $1 LIMIT 1`,
        [id],
      )]);
      if (sessaoRes.rowCount === 0) {
        return res.status(404).json({ error: "Sessão não encontrada" });
      }

      if (sessaoRes.rows[0].fim_em !== null) {
        return res.status(400).json({ error: "Sessão já está terminada" });
      }

      if (!sessionEventsBus.hasActiveSessionStream(id)) {
        return res.status(400).json({
          error: "Cliente não está conectado ao canal de comandos em tempo real. O bot pode estar parado.",
        });
      }

      await Promise.race([stop, db.query(
        `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
         VALUES ($1, $2, 'PRINT_TELA_SESSAO', $3)`,
        [sessaoRes.rows[0].id_utilizador, req.auth?.sub || "admin-panel", JSON.stringify({ session_id: id, request_id: requestId })],
      )]);
      if (res.destroyed) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Prazo esgotado", { cause: "timeout" });
      for (const pending of sessionEventsBus.pendingScreenshotRequests.values()) {
        if (pending.sessionId === id) {
          return res.status(409).json({ error: "Já existe um pedido de captura nesta sessão." });
        }
      }

      const pending = sessionEventsBus.registerScreenshotRequest(requestId, id, remaining);
      try {
        const dispatched = sessionEventsBus.dispatchSessionCommand(id, {
          type: "TAKE_SCREENSHOT",
          requestId,
          timestamp: new Date().toISOString(),
        });
        if (!dispatched) sessionEventsBus.cancelScreenshotRequest(requestId);
      } catch {
        sessionEventsBus.cancelScreenshotRequest(requestId);
      }
      const result = await Promise.race([stop, pending]);
      return res.json({
        ok: true,
        id,
        screenshot_b64: result.screenshot_b64,
        width: result.width,
        height: result.height,
        duration_ms: result.duration_ms,
      });
    } catch (err) {
      if (res.destroyed || err.cause === "closed") return;
      if (err.cause === "timeout") {
        return res.status(504).json({ error: "O pedido de captura excedeu o prazo de 25 segundos." });
      }
      if (err.cause === "disconnected") {
        return res.status(503).json({ error: "O cliente perdeu a ligação durante o pedido." });
      }
      return res.status(500).json({ error: "Não foi possível concluir o pedido de captura." });
    } finally {
      clearTimeout(timer);
      res.off("close", onClose);
      sessionEventsBus.cancelScreenshotRequest(requestId);
    }
  });

  // DELETE /admin/sessoes/:id - Apagar registo de uma sessão individual
  router.delete("/sessoes/:id", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(`DELETE FROM sessoes WHERE id = $1 RETURNING id`, [id]);
      if (r.rowCount === 0) {
        return res.status(404).json({ error: "Sessão não encontrada" });
      }
      return res.json({ ok: true, id });
    } catch (err) {
      console.error("Erro ao apagar sessao:", err);
      return res.status(500).json({ error: "Erro ao apagar sessão" });
    }
  });

  // DELETE /admin/sessoes - Apagar múltiplas sessões (ex: todas as concluídas ou todas)
  router.delete("/sessoes", async (req, res) => {
    const { apenas_concluidas } = req.query;
    try {
      const where = apenas_concluidas === "true" ? "WHERE fim_em IS NOT NULL" : "";
      const r = await db.query(`DELETE FROM sessoes ${where}`);
      return res.json({ ok: true, deleted: r.rowCount });
    } catch (err) {
      console.error("Erro ao limpar sessoes:", err);
      return res.status(500).json({ error: "Erro ao limpar sessões" });
    }
  });

  // GET /admin/sessoes/:id/events - Obter timeline e telemetria de eventos da sessão
  router.get("/sessoes/:id/events", async (req, res) => {
    const { id } = req.params;
    const limit = req.query.limit ? Math.min(Math.max(parseInt(req.query.limit, 10) || 300, 1), 1000) : null;
    const offset = req.query.offset ? Math.max(parseInt(req.query.offset, 10) || 0, 0) : 0;

    try {
      // A read must never terminate a live session.
      const s = await db.query(
        `SELECT s.id, s.inicio_em, s.fim_em, s.hwid, s.servidor, s.configuracao, s.terminal_reason,
                COALESCE(
                  NULLIF(s.janela_processo, 'Desconhecida'),
                  (SELECT se.meta->>'window' FROM session_events se WHERE se.session_id = s.id AND se.tipo = 'BOT_START' AND se.meta->>'window' IS NOT NULL AND se.meta->>'window' != '' LIMIT 1),
                  'FiveM'
                ) AS janela_processo,
                u.nome_utilizador, u.id AS utilizador_id,
                EXTRACT(EPOCH FROM COALESCE(s.fim_em, GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em)) - s.inicio_em)::int AS duracao_segundos,
                CASE 
                  WHEN s.fim_em IS NOT NULL THEN 'concluida'
                  WHEN EXISTS (
                    SELECT 1 FROM session_events se
                    WHERE se.session_id = s.id AND (se.tipo LIKE '%CRASH%' OR se.tipo = 'FATAL_ERROR' OR se.tipo = 'BOT_STOP' OR se.tipo = 'ADMIN_STOP')
                  ) THEN 'concluida'
                  WHEN GREATEST(s.web_seen, (SELECT MAX(COALESCE(se.received_at,se.ts)) FROM session_events se WHERE se.session_id = s.id), s.inicio_em) < now() - INTERVAL '2 minutes' THEN 'concluida'
                  ELSE 'ativa' 
                END AS estado,
                (
                  SELECT COALESCE(
                    (SELECT NULLIF((se.meta->>'actions_done')::int, 0) FROM session_events se WHERE se.session_id = s.id AND se.tipo IN ('GOAL_REACHED', 'BOT_STOP') AND se.meta->>'actions_done' IS NOT NULL ORDER BY se.ts DESC LIMIT 1),
                    (
                      SELECT GREATEST(
                        0,
                        (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts ASC LIMIT 1)
                        -
                        (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                      )
                    )
                  )
                ) AS acoes_recolhidas,
                (
                  SELECT COALESCE(
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'GOAL_REACHED' ORDER BY ts DESC LIMIT 1),
                    (SELECT (meta->>'remaining')::int FROM session_events WHERE session_id = s.id AND tipo = 'ACTIONS_UPDATE' ORDER BY ts DESC LIMIT 1)
                  )
                ) AS acoes_restantes
         FROM sessoes s
         JOIN usuarios u ON s.id_utilizador = u.id
         WHERE s.id = $1
         LIMIT 1`,
        [id],
      );

      if (s.rowCount === 0) {
        return res.status(404).json({ error: "Sessão não encontrada" });
      }

      let evQuery = `SELECT id, session_id, tipo, ts, meta, received_at, source, client_seq FROM session_events WHERE session_id = $1 ORDER BY COALESCE(received_at,ts), id`;
      const queryParams = [id];

      if (limit !== null) {
        evQuery += ` LIMIT $2 OFFSET $3`;
        queryParams.push(limit, offset);
      }

      const ev = await db.query(evQuery, queryParams);

      let totalEvents = ev.rowCount;
      let hasMore = false;

      if (limit !== null) {
        const countRes = await db.query(
          `SELECT COUNT(*)::int AS total FROM session_events WHERE session_id = $1`,
          [id],
        );
        totalEvents = countRes.rows[0]?.total || 0;
        hasMore = offset + ev.rowCount < totalEvents;
      }

      return res.json({
        sessao: s.rows[0],
        events: ev.rows,
        total: totalEvents,
        has_more: hasMore,
      });
    } catch (err) {
      console.error("Erro ao obter eventos da sessao:", err);
      return res.status(500).json({ error: "Erro interno ao carregar eventos da sessão" });
    }
  });

  // GET /admin/sessoes/:id/stuck-check - Deteção de bot preso em rotações contínuas
  router.get("/sessoes/:id/stuck-check", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(
        `SELECT tipo, ts, meta FROM session_events
         WHERE session_id = $1
         ORDER BY ts DESC
         LIMIT 60`,
        [id],
      );

      let consecutiveRelocates = 0;
      let firstRelocateTs = null;

      for (const ev of r.rows) {
        if (ev.tipo === "SWEEP_RELOCATE") {
          consecutiveRelocates++;
          firstRelocateTs = ev.ts;
        } else if (ev.tipo === "TARGET_LOCKED") {
          break;
        }
      }

      const stuck = consecutiveRelocates >= 10;
      return res.json({
        stuck,
        consecutive_relocates: consecutiveRelocates,
        stuck_since: firstRelocateTs,
      });
    } catch (err) {
      console.error("Erro ao verificar estado preso da sessão:", err);
      return res.status(500).json({ error: "Erro ao verificar estado" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // AUDITORIA
  // ══════════════════════════════════════════════════════════════════════════

  router.get("/auditoria", async (req, res) => {
    const { limit = 50, offset = 0 } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const r = await db.query(
      `SELECT la.id, la.acao, la.detalhes, la.criado_em,
              la.id_utilizador_afetado, la.id_administrador,
              COUNT(*) OVER() AS total
       FROM logs_auditoria la
       ORDER BY la.criado_em DESC
       LIMIT $1 OFFSET $2`,
      [lim, off],
    );

    const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
    return res.json({
      rows: r.rows.map(({ total: _t, ...rest }) => rest),
      total,
    });
  });

  return router;
}
