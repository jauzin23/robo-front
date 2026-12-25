import { readSummary } from "./sessionReads.js";
import { randomUUID } from "node:crypto";
import { sessionEventsBus } from "../lib/sessionEventsBus.js";
import { requireRole } from "../middleware/auth.js";

const SCREENSHOT_TIMEOUT_MS = 25_000;

export function adminSessions(router, db) {
  // ══════════════════════════════════════════════════════════════════════════
  // SESSÕES ATIVAS (Dashboard)
  // ══════════════════════════════════════════════════════════════════════════

  router.get("/sessoes", async (req, res) => {
    const { limit = 50, offset = 0, ativas_only, q } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const conditions = [];
    const filterParams = [];

    if (ativas_only === "true") {
      conditions.push("s.fim_em IS NULL AND s.estado = 'ativa'");
    }

    if (q && typeof q === "string" && q.trim()) {
      filterParams.push(`%${q.trim()}%`);
      const qIdx = filterParams.length;
      conditions.push(
        `(u.nome_utilizador ILIKE $${qIdx} OR s.servidor ILIKE $${qIdx} OR s.hwid ILIKE $${qIdx} OR s.id::text ILIKE $${qIdx} OR s.janela_processo ILIKE $${qIdx})`,
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Para a query com LIMIT e OFFSET, os dois primeiros parâmetros são lim e off
    const queryConditions = conditions.map((cond) => {
      // Ajusta índices de $1..$N para $3..$(N+2)
      return cond.replace(/\$(\d+)/g, (_, idx) => `$${parseInt(idx, 10) + 2}`);
    });
    const queryWhere =
      queryConditions.length > 0
        ? `WHERE ${queryConditions.join(" AND ")}`
        : "";
    const rowParams = [lim, off, ...filterParams];

    try {
      const [rowsRes, countRes] = await Promise.all([
        db.query(
          `SELECT s.*,u.nome_utilizador,u.id AS utilizador_id FROM vv_sessions s
           JOIN usuarios u ON s.id_utilizador = u.id
           ${queryWhere}
           ORDER BY s.inicio_em DESC,s.id
           LIMIT $1 OFFSET $2`,
          rowParams,
        ),
        db.query(
          `SELECT COUNT(*)::int AS total
           FROM ${filterParams.length ? "vv_sessions" : "vv_presence"} s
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
    const range =
      req.query.range === "30d"
        ? "30d"
        : req.query.range === "7d"
          ? "7d"
          : "24h";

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
          COUNT(s.id) FILTER (WHERE s.estado='concluida')::int AS concluidas,
          COUNT(s.id) FILTER (WHERE s.estado='ativa')::int AS ativas
        FROM time_buckets b
        LEFT JOIN vv_presence s ON s.inicio_em >= b.bucket AND s.inicio_em < b.bucket + INTERVAL '${stepInterval}'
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
      return res
        .status(500)
        .json({ error: "Erro ao obter atividade de sessões" });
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
          [
            sessaoRes.rows[0].id_utilizador,
            JSON.stringify({ session_id: id, execute_action }),
          ],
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
  router.post(
    "/sessoes/:id/screenshot",
    (req, res, next) => {
      if (req.panelSession) {
        return next();
      }
      return requireRole("admin")(req, res, next);
    },
    async (req, res) => {
      const { id } = req.params;
      res.set("Cache-Control", "no-store");
      const requestId = randomUUID();
      const deadline = Date.now() + SCREENSHOT_TIMEOUT_MS;
      // O prazo começa antes da primeira consulta. Uma consulta atrasada nunca
      // deve provocar um pedido ao cliente depois de o operador ter desistido.
      let timer;
      let onClose;
      const stop = new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Prazo esgotado", { cause: "timeout" })),
          SCREENSHOT_TIMEOUT_MS,
        );
        onClose = () =>
          reject(new Error("Pedido interrompido", { cause: "closed" }));
        res.once("close", onClose);
      });
      try {
        const sessaoRes = await Promise.race([
          stop,
          db.query(
            `SELECT id, id_utilizador, fim_em FROM sessoes WHERE id = $1 LIMIT 1`,
            [id],
          ),
        ]);
        if (sessaoRes.rowCount === 0) {
          return res.status(404).json({ error: "Sessão não encontrada" });
        }

        if (sessaoRes.rows[0].fim_em !== null) {
          return res.status(400).json({ error: "Sessão já está terminada" });
        }

        if (!sessionEventsBus.hasActiveSessionStream(id)) {
          return res.status(400).json({
            error:
              "Cliente não está conectado ao canal de comandos em tempo real. O bot pode estar parado.",
          });
        }

        await Promise.race([
          stop,
          db.query(
            `INSERT INTO logs_auditoria (id_utilizador_afetado, id_administrador, acao, detalhes)
         VALUES ($1, $2, 'PRINT_TELA_SESSAO', $3)`,
            [
              sessaoRes.rows[0].id_utilizador,
              req.auth?.sub || "admin-panel",
              JSON.stringify({ session_id: id, request_id: requestId }),
            ],
          ),
        ]);
        if (res.destroyed) return;
        const remaining = deadline - Date.now();
        if (remaining <= 0)
          throw new Error("Prazo esgotado", { cause: "timeout" });
        for (const pending of sessionEventsBus.pendingScreenshotRequests.values()) {
          if (pending.sessionId === id) {
            return res
              .status(409)
              .json({ error: "Já existe um pedido de captura nesta sessão." });
          }
        }

        const pending = sessionEventsBus.registerScreenshotRequest(
          requestId,
          id,
          remaining,
        );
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
          return res
            .status(504)
            .json({
              error: "O pedido de captura excedeu o prazo de 25 segundos.",
            });
        }
        if (err.cause === "disconnected") {
          return res
            .status(503)
            .json({ error: "O cliente perdeu a ligação durante o pedido." });
        }
        return res
          .status(500)
          .json({ error: "Não foi possível concluir o pedido de captura." });
      } finally {
        clearTimeout(timer);
        res.off("close", onClose);
        sessionEventsBus.cancelScreenshotRequest(requestId);
      }
    },
  );

  // DELETE /admin/sessoes/:id - Apagar registo de uma sessão individual
  router.delete("/sessoes/:id", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(
        `DELETE FROM sessoes WHERE id = $1 RETURNING id`,
        [id],
      );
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
      const where =
        apenas_concluidas === "true" ? "WHERE fim_em IS NOT NULL" : "";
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
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 50, 1),
      1000,
    );
    const offset = req.query.offset
      ? Math.max(parseInt(req.query.offset, 10) || 0, 0)
      : 0;

    try {
      // A read must never terminate a live session.
      const sessao = await readSummary(db, id);
      if (!sessao) {
        return res.status(404).json({ error: "Sessão não encontrada" });
      }

      if (sessao.details_expired_at)
        return res.json({ sessao, events: [], total: 0, has_more: false });
      const [ev, count] = await Promise.all([
        db.query(
          `SELECT id,session_id,tipo,ts,meta,received_at,source,client_seq
          FROM session_events WHERE session_id=$1 ORDER BY coalesce(received_at,ts),id LIMIT $2 OFFSET $3`,
          [id, limit, offset],
        ),
        db.query(
          "SELECT COUNT(*)::int AS total FROM session_events WHERE session_id=$1",
          [id],
        ),
      ]);
      const totalEvents = count.rows[0].total;
      const hasMore = offset + ev.rowCount < totalEvents;
      return res.json({
        sessao,
        events: ev.rows,
        total: totalEvents,
        has_more: hasMore,
      });
    } catch (err) {
      console.error("Erro ao obter eventos da sessao:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao carregar eventos da sessão" });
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
}
