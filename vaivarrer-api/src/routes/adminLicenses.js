import { sendLicenseKeyDM } from "../bot/index.js";

export function adminLicenses(router, db) {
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
      return res.json(
        r.rows[0] || {
          total: 0,
          ativas: 0,
          expiradas: 0,
          vitalicias: 0,
          com_hwid: 0,
        },
      );
    } catch (err) {
      console.error("Erro ao obter estatísticas de licenças:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao carregar estatísticas de licenças" });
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
      where +=
        " AND u.chave_tipo != 'vitalicio' AND u.chave_expira_em IS NOT NULL AND u.chave_expira_em <= now()";
    } else if (status === "ativa") {
      where +=
        " AND (u.chave_tipo = 'vitalicio' OR (u.chave_expira_em IS NOT NULL AND u.chave_expira_em > now()))";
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
          COUNT(s.id) FILTER (WHERE estado='ativa')::int AS sessoes_ativas,
          MAX(s.inicio_em) AS ultima_sessao_em,
          COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(s.fim_em, now()) - s.inicio_em)::int), 0)::float8 AS tempo_total_segundos
         FROM vv_presence s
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
      return res
        .status(500)
        .json({ error: "Erro interno ao obter detalhes da licença" });
    }
  });

  // GET /admin/licencas/:id/sessoes - Histórico recente de sessões desta licença
  router.get("/licencas/:id/sessoes", async (req, res) => {
    const { id } = req.params;
    try {
      const r = await db.query(
        `SELECT s.* FROM vv_sessions s
         WHERE s.id_utilizador = $1
         ORDER BY s.inicio_em DESC
         LIMIT 20`,
        [id],
      );
      return res.json(r.rows);
    } catch (err) {
      console.error("Erro ao obter sessões da licença:", err);
      return res
        .status(500)
        .json({ error: "Erro interno ao carregar sessões" });
    }
  });

  // POST /admin/licencas - Criar licença
  router.post("/licencas", async (req, res) => {
    const { nome_utilizador, tipo = "vitalicio", discord_id } = req.body;
    if (
      !nome_utilizador ||
      typeof nome_utilizador !== "string" ||
      !nome_utilizador.trim()
    )
      return res.status(400).json({ error: "nome_utilizador é obrigatório" });

    const { randomBytes: rb } = await import("node:crypto");
    const chave = rb(24).toString("base64url");

    let expira_em = null;
    if (tipo === "uma_semana") expira_em = new Date(Date.now() + 7 * 86400000);
    if (tipo === "um_mes") expira_em = new Date(Date.now() + 30 * 86400000);

    const cleanDiscordId =
      discord_id && typeof discord_id === "string" && discord_id.trim()
        ? discord_id.trim()
        : null;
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
          [
            id,
            "admin-web",
            "CRIAR_LICENCA",
            JSON.stringify({
              nome_utilizador,
              tipo,
              expira_em,
              discord_id: cleanDiscordId,
            }),
          ],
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
          error:
            "Já existe uma licença registada com este Discord ID ou chave. Para emitir uma nova licença a este utilizador, apague a licença anterior primeiro.",
        });
      return res.status(500).json({ error: "Erro interno ao criar licença" });
    }
  });

  // PATCH /admin/licencas/:id - Atualizar dados da licença (todas as colunas suportadas)
  router.patch("/licencas/:id", async (req, res) => {
    const { id } = req.params;
    const {
      nome_utilizador,
      discord_id,
      chave_tipo,
      expira_em,
      hwid,
      bloqueado,
      role,
    } = req.body;

    const updates = [];
    const params = [id];

    if (nome_utilizador !== undefined) {
      if (
        typeof nome_utilizador !== "string" ||
        nome_utilizador.trim().length < 2
      ) {
        return res
          .status(400)
          .json({ error: "nome_utilizador deve ter pelo menos 2 caracteres" });
      }
      params.push(nome_utilizador.trim());
      updates.push(`nome_utilizador = $${params.length}`);
    }

    if (discord_id !== undefined) {
      const cleanDisc =
        discord_id && typeof discord_id === "string" && discord_id.trim()
          ? discord_id.trim()
          : null;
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
      const cleanHwid =
        hwid && typeof hwid === "string" && hwid.trim() ? hwid.trim() : null;
      params.push(cleanHwid);
      updates.push(`hwid = $${params.length}`);
    }

    if (bloqueado !== undefined) {
      params.push(Boolean(bloqueado));
      updates.push(`bloqueado = $${params.length}`);
    }

    if (role !== undefined) {
      if (role !== "cliente" && role !== "admin") {
        return res
          .status(400)
          .json({ error: "role inválido (cliente ou admin)" });
      }
      params.push(role);
      updates.push(`role = $${params.length}`);
    }

    if (updates.length === 0) {
      return res
        .status(400)
        .json({ error: "Nenhum campo fornecido para atualização" });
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
      return res
        .status(500)
        .json({ error: "Erro interno ao atualizar licença" });
    }
  });

  // GET /admin/seguranca/incidentes - Listar tentativas de acesso suspeitas / HWID divergente
  router.get("/seguranca/incidentes", async (req, res) => {
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 50, 1),
      200,
    );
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
      return res
        .status(500)
        .json({ error: "Erro interno ao listar incidentes de seguranca" });
    }
  });

  // PATCH /admin/licencas/:id/renovar - Renovação inteligente de licença
  router.patch("/licencas/:id/renovar", async (req, res) => {
    const { id } = req.params;
    const {
      tipo = "um_mes",
      extender = true,
      expira_em: customExpiraEm,
    } = req.body;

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
          [
            id,
            "admin-web",
            "RENOVAR_LICENCA",
            JSON.stringify({ tipo, expira_em: novoExpiraEm, extender }),
          ],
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
      const r = await db.query(
        `UPDATE usuarios SET hwid = NULL WHERE id = $1 RETURNING id, nome_utilizador`,
        [id],
      );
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
          [
            id,
            "admin-web",
            "REGENERAR_CHAVE",
            JSON.stringify({
              novaChave: `${novaChave.slice(0, 6)}...`,
              dm_enviada: dmEnviada,
            }),
          ],
        );
      } catch (_) {}

      return res.json({
        ok: true,
        chave: novaChave,
        dm_enviada: dmEnviada,
        dm_erro: dmErro,
      });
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
        return res
          .status(500)
          .json({ error: "Erro interno ao revogar licença" });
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
          [
            id,
            "admin-web",
            "APAGAR_LICENCA",
            JSON.stringify({
              nome_utilizador: user.nome_utilizador,
              discord_id: user.discord_id,
            }),
          ],
        );
      } catch (_) {}

      return res.json({
        ok: true,
        apagado: true,
        id,
        nome_utilizador: user.nome_utilizador,
      });
    } catch (err) {
      console.error("Erro ao apagar licença:", err);
      return res.status(500).json({ error: "Erro interno ao apagar licença" });
    }
  });
}
