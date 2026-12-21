import { Router } from "express";
import { requireRole } from "../middleware/auth.js";
import { requireActiveLicense } from "../middleware/requireLicense.js";
import { rateLimiters } from "../middleware/rateLimiters.js";
import { sendSessionCompletionDM } from "../bot/index.js";
import { logger } from "../lib/logger.js";
import { sessionEventsBus } from "../lib/sessionEventsBus.js";

function parseUuid(val, label = "id") {
  if (typeof val !== "string" || !/^[0-9a-f-]{36}$/.test(val))
    throw Object.assign(new Error(`${label} must be a valid UUID`), { status: 400 });
  return val;
}

export function clienteSessoesRoutes({ db }) {
  const router = Router();
  router.use(requireRole("cliente"));
  router.use(requireActiveLicense({ db }));

  router.get("/", async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query?.limit ?? "50", 10) || 50, 1), 200);
    const offset = Math.max(parseInt(req.query?.offset ?? "0", 10) || 0, 0);
    const userId = req.auth.sub;

    try {
      const [rowsRes, countRes] = await Promise.all([
        db.query(
          `SELECT s.id, s.inicio_em, s.fim_em, s.hwid, s.servidor, s.configuracao,
                  gs.logo_url AS servidor_logo_url,
                  COALESCE(
                    NULLIF(s.janela_processo, 'Desconhecida'),
                    (SELECT se.meta->>'window' FROM session_events se WHERE se.session_id = s.id AND se.tipo = 'BOT_START' AND se.meta->>'window' IS NOT NULL AND se.meta->>'window' != '' LIMIT 1),
                    'FiveM'
                  ) AS janela_processo,
                  EXTRACT(EPOCH FROM COALESCE(s.fim_em, now()) - s.inicio_em)::int AS duracao_segundos,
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
                  ) AS acoes_recolhidas
           FROM sessoes s
           LEFT JOIN LATERAL (
             SELECT logo_url FROM gta_servers
             WHERE LOWER(TRIM(name)) = LOWER(TRIM(s.servidor))
             ORDER BY ativo DESC, id LIMIT 1
           ) gs ON true
           WHERE s.id_utilizador = $3
           ORDER BY s.inicio_em DESC
           LIMIT $1 OFFSET $2`,
          [limit, offset, userId],
        ),
        db.query(
          `SELECT COUNT(*)::int AS total FROM sessoes WHERE id_utilizador = $1`,
          [userId],
        ),
      ]);

      const rows = rowsRes.rows || [];
      const total = countRes.rows[0]?.total ?? 0;
      return res.json({ rows, total });
    } catch (err) {
      console.error("Erro ao carregar sessões do cliente:", err);
      return res.status(500).json({ error: "internal_error" });
    }
  });

  router.post("/iniciar", rateLimiters.sessoes, async (req, res) => {
    const hwid = req.body?.hwid;
    if (typeof hwid !== "string" || hwid.length < 1)
      return res.status(400).json({ error: "hwid is required" });

    const userId = req.auth.sub;
    const janelaProcesso = req.body?.janela_processo?.trim() || "FiveM";
    const servidor = req.body?.servidor || "N/A";
    const configuracao = req.body?.configuracao && typeof req.body.configuracao === "object"
      ? JSON.stringify(req.body.configuracao)
      : null;
    
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM usuarios WHERE id=$1 FOR UPDATE", [userId]);
      await client.query(
        `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
        [userId],
      );
      const r = await client.query(
        `INSERT INTO sessoes (id_utilizador, hwid, janela_processo, servidor, configuracao) VALUES ($1, $2, $3, $4, $5) RETURNING id, inicio_em`,
        [userId, hwid, janelaProcesso, servidor, configuracao],
      );
      await client.query("COMMIT");
      return res.json(r.rows[0]);
    } catch (e) {
      await client.query("ROLLBACK");
      console.error(e);
      return res.status(500).json({ error: "internal_error" });
    } finally {
      client.release();
    }
  });

  router.post("/terminar", rateLimiters.sessoes, async (req, res) => {
    const sessionId = parseUuid(req.body?.sessionId, "sessionId");
    const r = await db.query(
      `UPDATE sessoes SET fim_em = now() WHERE id = $1 AND id_utilizador = $2 AND fim_em IS NULL RETURNING id`,
      [sessionId, req.auth.sub],
    );
    if (r.rows.length === 0)
      return res.status(404).json({ error: "sessao_nao_encontrada_ou_ja_terminada" });
    return res.json({ success: true });
  });

  router.post("/fechar-aberta", rateLimiters.sessoes, async (req, res) => {
    const sessionId = req.body?.sessionId;
    if (sessionId && typeof sessionId === "string" && /^[0-9a-f-]{36}$/.test(sessionId)) {
      await db.query(
        `UPDATE sessoes SET fim_em = COALESCE(fim_em, now()) WHERE id = $1 AND id_utilizador = $2 AND fim_em IS NULL`,
        [sessionId, req.auth.sub],
      );
    } else {
      await db.query(
        `UPDATE sessoes SET fim_em = COALESCE(fim_em, now()) WHERE id_utilizador = $1 AND fim_em IS NULL`,
        [req.auth.sub],
      );
    }
    return res.json({ success: true });
  });

  router.post("/:id/fechar", rateLimiters.sessoes, async (req, res) => {
    let sessionId;
    try {
      sessionId = parseUuid(req.params.id, "id");
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    await db.query(
      `UPDATE sessoes SET fim_em = COALESCE(fim_em, now()) WHERE id = $1 AND id_utilizador = $2 AND fim_em IS NULL`,
      [sessionId, req.auth.sub],
    );
    return res.json({ success: true });
  });

  // GET /cliente/sessoes/:id/commands - Canal SSE em tempo real para comandos instantâneos do servidor (ex: ADMIN_STOP)
  router.get("/:id/commands", async (req, res) => {
    let sessionId;
    try {
      sessionId = parseUuid(req.params.id, "id");
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    try {
      const sessao = await db.query(
        `SELECT id, id_utilizador, fim_em FROM sessoes WHERE id = $1 LIMIT 1`,
        [sessionId],
      );
      if (sessao.rowCount === 0) {
        return res.status(404).json({ error: "sessao_nao_encontrada" });
      }
      if (sessao.rows[0].id_utilizador !== req.auth.sub) {
        return res.status(403).json({ error: "proibido" });
      }

      // Configuração de cabeçalhos SSE com bypass estrito de buffering Cloudflare/Proxies
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.setHeader("Content-Encoding", "none");
      if (res.socket && typeof res.socket.setNoDelay === "function") {
        res.socket.setNoDelay(true);
      }
      res.flushHeaders?.();

      // Se a sessão já estava terminada por ordem administrativa ou fechada
      if (sessao.rows[0].fim_em) {
        const stopEv = await db.query(
          `SELECT tipo, meta FROM session_events WHERE session_id = $1 AND tipo = 'ADMIN_STOP' LIMIT 1`,
          [sessionId],
        );
        const reason = stopEv.rowCount > 0 ? "ADMIN_STOP" : "SESSION_CLOSED";
        res.write(`data: ${JSON.stringify({ type: "ADMIN_STOP", reason, ts: new Date().toISOString() })}\n\n`);
        return res.end();
      }

      sessionEventsBus.registerSessionStream(sessionId, res, req.auth.sub);
    } catch (err) {
      console.error("Erro no stream de comandos:", err);
      return res.status(500).json({ error: "internal_error" });
    }
  });

  // POST /cliente/sessoes/:id/events - Registo em tempo real de eventos da sessão
  router.post("/:id/events", rateLimiters.sessaoEvents, async (req, res) => {
    let sessionId;
    try {
      sessionId = parseUuid(req.params.id, "id");
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const { tipo, meta, ts } = req.body || {};
    if (!tipo || typeof tipo !== "string") {
      return res.status(400).json({ error: "campo 'tipo' é obrigatório" });
    }

    try {
      const sessao = await db.query(
        `SELECT id, id_utilizador, servidor, janela_processo, fim_em FROM sessoes WHERE id = $1 LIMIT 1`,
        [sessionId],
      );
      if (sessao.rowCount === 0) {
        return res.status(404).json({ error: "sessao_nao_encontrada" });
      }
      if (sessao.rows[0].id_utilizador !== req.auth.sub) {
        return res.status(403).json({ error: "proibido" });
      }

      const tipoUpper = tipo.trim().toUpperCase();

      // Nível 2 de Defesa: Se a sessão já foi finalizada ou parada pelo Administrador
      if (sessao.rows[0].fim_em !== null) {
        const isExitEvent = tipoUpper === "BOT_STOP" || tipoUpper === "SESSION_STOP" || tipoUpper === "BOT_CRASH";

        // Se for evento de saída limpo ou crash, permitimos gravar no histórico
        if (!isExitEvent) {
          const stopCheck = await db.query(
            `SELECT 1 FROM session_events WHERE session_id = $1 AND tipo = 'ADMIN_STOP' LIMIT 1`,
            [sessionId],
          );
          const isStop = stopCheck.rowCount > 0;
          return res.status(410).json({
            error: "session_stopped",
            stop_reason: isStop ? "ADMIN_STOP" : "SESSION_CLOSED",
            message: isStop ? "Sessão interrompida remotamente pelo Administrador." : "Sessão já se encontra concluída.",
          });
        }
      }

      const eventDate = ts ? new Date(ts) : new Date();
      const validDate = isNaN(eventDate.getTime()) ? new Date() : eventDate;

      const r = await db.query(
        `INSERT INTO session_events (session_id, tipo, meta, ts, source, client_seq)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, ts`,
        [
          sessionId,
          tipo.trim().toUpperCase(),
          meta && typeof meta === "object" ? JSON.stringify(meta) : "{}",
          validDate,
          meta?.source === "python" ? "python" : meta?.detected_by === "go_supervisor" ? "go" : "client",
          Number.isSafeInteger(meta?.seq) && meta.seq >= 0 ? meta.seq : null,
        ],
      );

      const winTitle = meta && typeof meta.window === "string" ? meta.window.trim() : "";
      if (winTitle && winTitle !== "Desktop") {
        await db.query(
          `UPDATE sessoes 
           SET janela_processo = $1 
           WHERE id = $2 AND (janela_processo IS NULL OR janela_processo = 'Desconhecida' OR janela_processo = 'FiveM' OR janela_processo = '')`,
          [winTitle, sessionId],
        ).catch((err) => console.warn("Aviso ao atualizar janela da sessão:", err));
      }

      const srvName = meta && typeof meta.server === "string" ? meta.server.trim() : "";
      if (srvName) {
        await db.query(
          `UPDATE sessoes 
           SET servidor = $1 
           WHERE id = $2 AND (servidor IS NULL OR servidor = 'N/A' OR servidor = '')`,
          [srvName, sessionId],
        ).catch((err) => console.warn("Aviso ao atualizar servidor da sessão:", err));
      }

      const tipoNormalized = tipo.trim().toUpperCase();
      if (
        tipoNormalized === "BOT_CRASH" ||
        tipoNormalized === "BOT_STOP" ||
        tipoNormalized === "SESSION_END" ||
        tipoNormalized === "SESSION_STOP" ||
        tipoNormalized.includes("CRASH") ||
        tipoNormalized === "FATAL_ERROR" ||
        tipoNormalized === "TIMEOUT"
      ) {
        await db.query(
          `UPDATE sessoes 
           SET fim_em = COALESCE(fim_em, now()) 
           WHERE id = $1 AND fim_em IS NULL`,
          [sessionId],
        ).catch((err) => console.warn("Aviso ao fechar sessão em crash/stop:", err));
      }

      return res.status(201).json(r.rows[0]);
    } catch (e) {
      console.error("Erro ao gravar evento da sessao:", e);
      return res.status(500).json({ error: "internal_error" });
    }
  });

  // POST /cliente/sessoes/:id/screenshot - Resposta do cliente com o screenshot solicitado pelo admin
  router.post("/:id/screenshot", rateLimiters.sessaoEvents, async (req, res) => {
    const reject = (status, error) => res.status(status).json({ ok: false, delivered: false, error });
    let sessionId;
    let requestId;
    try {
      sessionId = parseUuid(req.params.id, "id");
      requestId = parseUuid(req.body?.requestId, "requestId");
    } catch (err) {
      return reject(400, err.message);
    }

    try {
      const sessao = await db.query(
        `SELECT id, id_utilizador, fim_em FROM sessoes WHERE id = $1 LIMIT 1`,
        [sessionId],
      );
      if (sessao.rowCount === 0) {
        return reject(404, "sessao_nao_encontrada");
      }
      if (sessao.rows[0].id_utilizador !== req.auth.sub) {
        return reject(403, "proibido");
      }
      if (sessao.rows[0].fim_em !== null) {
        return reject(410, "session_stopped");
      }

      // Validar e consumir sem await para não aceitar respostas tardias ou duplicadas.
      const pending = sessionEventsBus.pendingScreenshotRequests.get(requestId);
      if (!pending || pending.sessionId !== sessionId || Date.now() >= pending.expiresAt) {
        return reject(410, "screenshot_request_inactive");
      }

      const { screenshot_b64, width, height, error } = req.body;
      if (error != null) {
        if (typeof error !== "string" || !error.trim() || screenshot_b64 != null) {
          return reject(400, "invalid_screenshot_response");
        }
        // Nunca propagar texto livre do cliente para o painel ou os registos.
        const delivered = sessionEventsBus.resolveScreenshotRequest(requestId, {
          error: "O cliente não conseguiu concluir a captura.",
        });
        if (!delivered) return reject(410, "screenshot_request_inactive");
        return res.json({ ok: false, delivered: true, error: "screenshot_failed" });
      }

      if (typeof screenshot_b64 !== "string" || !screenshot_b64.trim() ||
          [width, height].some(n => n != null && (!Number.isSafeInteger(n) || n <= 0))) {
        return reject(400, "invalid_screenshot_response");
      }
      const delivered = sessionEventsBus.resolveScreenshotRequest(requestId, {
        screenshot_b64,
        width: width ?? 0,
        height: height ?? 0,
      });
      if (!delivered) return reject(410, "screenshot_request_inactive");

      const source = req.body?.source === "go_native" ? "go_native" : "python_bot";
      await db.query(
        `INSERT INTO session_events (session_id, tipo, meta, ts)
         VALUES ($1, 'ADMIN_SCREENSHOT', $2, now())`,
        [
          sessionId,
          JSON.stringify({
            request_id: requestId,
            width: width || null,
            height: height || null,
            source,
          }),
        ],
      ).catch((err) => console.warn("Aviso ao registar evento de screenshot:", err));

      return res.json({ ok: true, delivered: true });
    } catch (err) {
      console.error("Erro ao receber screenshot do cliente:", err);
      return reject(500, "internal_error");
    }
  });

  // POST /cliente/sessoes/:id/concluir - Conclusão por meta com envio de screenshot 1:1 e notificação
  router.post("/:id/concluir", rateLimiters.sessoes, async (req, res) => {
    let sessionId;
    try {
      sessionId = parseUuid(req.params.id, "id");
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const {
      screenshot_b64,
      actions_done,
      remaining,
      duration_seconds,
      exit_action,
      notify_discord,
      status,
      reason,
    } = req.body || {};

    try {
      const sess = await db.query(
        `SELECT s.id, s.servidor, u.discord_id, u.nome_utilizador
         FROM sessoes s
         JOIN usuarios u ON u.id = s.id_utilizador
         WHERE s.id = $1 AND s.id_utilizador = $2
         LIMIT 1`,
        [sessionId, req.auth.sub],
      );

      if (sess.rowCount === 0) {
        logger.warn({ sessionId, userId: req.auth.sub }, "Tentativa de concluir sessão inexistente ou não autorizada");
        return res.status(404).json({ error: "sessao_nao_encontrada" });
      }

      const userRow = sess.rows[0];
      const discordId = userRow.discord_id;
      logger.info(
        {
          sessionId,
          userId: req.auth.sub,
          userName: userRow.nome_utilizador,
          servidor: userRow.servidor,
          discordId: discordId ? `${discordId.slice(0, 4)}***` : null,
          hasScreenshot: Boolean(screenshot_b64),
          actionsDone: actions_done,
          status,
          reason,
        },
        "Pedido de conclusão de sessão recebido",
      );

      await db.query(
        `UPDATE sessoes SET fim_em = COALESCE(fim_em, now()) WHERE id = $1`,
        [sessionId],
      );

      const eventType = status === "preso" ? "BOT_STOP" : "GOAL_REACHED";
      await db.query(
        `INSERT INTO session_events (session_id, tipo, meta, ts)
         VALUES ($1, $2, $3, now())`,
        [
          sessionId,
          eventType,
          JSON.stringify({
            actions_done: actions_done || 0,
            remaining: remaining ?? 0,
            exit_action: exit_action || "Paragem do Agente",
            duration_seconds: duration_seconds || 0,
            status: status || "concluida",
            reason: reason || (status === "preso" ? "Interrompido por inatividade / sem alvos visíveis" : "Meta alcançada"),
          }),
        ],
      ).catch((err) => console.warn("Aviso ao registar evento de meta:", err));

      const shouldNotify = notify_discord !== false;
      if (shouldNotify) {
        let imageBuffer = null;
        if (screenshot_b64 && typeof screenshot_b64 === "string") {
          try {
            const cleanB64 = screenshot_b64.replace(/^data:image\/\w+;base64,/, "");
            imageBuffer = Buffer.from(cleanB64, "base64");
          } catch (b64Err) {
            logger.warn({ sessionId, err: b64Err.message }, "Falha ao converter screenshot base64 para buffer");
          }
        }

        void sendSessionCompletionDM(discordId, {
          servidor: userRow.servidor,
          actionsDone: actions_done || 0,
          remaining: remaining ?? 0,
          durationSec: duration_seconds || 0,
          imageBuffer,
          userName: userRow.nome_utilizador,
          status,
          reason,
        });
      } else {
        logger.info({ sessionId }, "Notificação Discord ignorada porque notify_discord está falso");
      }

      return res.json({ ok: true });
    } catch (err) {
      logger.error({ sessionId, err: err.message }, "Erro ao concluir sessão");
      return res.status(500).json({ error: "internal_error" });
    }
  });

  return router;
}
