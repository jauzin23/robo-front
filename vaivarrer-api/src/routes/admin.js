import { Router } from "express";
import { randomBytes, createCipheriv, createHash } from "node:crypto";
import { writeFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { join, extname } from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";

// Admin panel sem autenticação no MVP.
// TODO: Adicionar requireRole("admin") quando auth for implementada.

const MODELS_DIR = process.env.MODELS_DIR ?? "/data/models";

// ─── Encripta buffer com AES-256-GCM usando chave derivada da env ─────────────
// Esta chave é a "chave mestra" que encripta os modelos em disco.
// A chave one-time por execução é gerada em models.js na hora do download.
function encryptForStorage(plainBuffer) {
  const masterKey = Buffer.from(
    createHash("sha256")
      .update(process.env.JWT_SECRET ?? "change-me")
      .digest()
  ); // 32 bytes
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, nonce);
  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag   = cipher.getAuthTag();
  return Buffer.concat([nonce, encrypted, authTag]);
}

export function adminRoutes({ db }) {
  const router = Router();

  // ══════════════════════════════════════════════════════════════════════════
  // LICENÇAS
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/licencas — Listar todas as licenças
  router.get("/licencas", async (req, res) => {
    const { limit = 50, offset = 0, q } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    let where = "WHERE 1=1";
    const params = [lim, off];

    if (q) {
      params.push(`%${q}%`);
      where += ` AND (u.nome_utilizador ILIKE $${params.length} OR u.chave ILIKE $${params.length} OR u.id ILIKE $${params.length})`;
    }

    const r = await db.query(
      `SELECT u.id, u.nome_utilizador, u.hwid, u.chave, u.chave_tipo,
              u.chave_expira_em AS expira_em, u.role, u.criado_em,
              COUNT(*) OVER() AS total
       FROM usuarios u
       ${where}
       ORDER BY u.criado_em DESC
       LIMIT $1 OFFSET $2`,
      params
    );

    const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
    return res.json({ rows: r.rows.map(({ total: _t, ...rest }) => rest), total });
  });

  // POST /admin/licencas — Criar licença manual (sem Discord)
  router.post("/licencas", async (req, res) => {
    const { nome_utilizador, tipo = "vitalicio", discord_id } = req.body;
    if (!nome_utilizador) return res.status(400).json({ error: "nome_utilizador obrigatório" });

    const { randomBytes: rb } = await import("node:crypto");
    const chave = rb(24).toString("base64url");

    let expira_em = null;
    if (tipo === "uma_semana") expira_em = new Date(Date.now() + 7  * 86400000);
    if (tipo === "um_mes")    expira_em = new Date(Date.now() + 30 * 86400000);

    const id = discord_id ?? `manual-${Date.now()}`;

    try {
      await db.query(
        `INSERT INTO usuarios (id, nome_utilizador, chave, chave_tipo, chave_expira_em)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, nome_utilizador, chave, tipo, expira_em]
      );
      return res.status(201).json({ id, chave, tipo, expira_em });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: "ID já existe" });
      return res.status(500).json({ error: "Erro interno" });
    }
  });

  // DELETE /admin/licencas/:id — Revogar licença (apaga HWID e expira agora)
  router.delete("/licencas/:id", async (req, res) => {
    await db.query(
      `UPDATE usuarios
       SET hwid = NULL, chave_expira_em = now() - interval '1 second'
       WHERE id = $1`,
      [req.params.id]
    );
    return res.json({ ok: true });
  });

  // PATCH /admin/licencas/:id/reset-hwid — Remove HWID (permite mudar de PC)
  router.patch("/licencas/:id/reset-hwid", async (req, res) => {
    await db.query(`UPDATE usuarios SET hwid = NULL WHERE id = $1`, [req.params.id]);
    return res.json({ ok: true });
  });

  // PATCH /admin/licencas/:id/renovar — Renovar licença
  router.patch("/licencas/:id/renovar", async (req, res) => {
    const { tipo = "um_mes" } = req.body;
    let expira_em = null;
    if (tipo === "uma_semana") expira_em = new Date(Date.now() + 7  * 86400000);
    if (tipo === "um_mes")    expira_em = new Date(Date.now() + 30 * 86400000);

    await db.query(
      `UPDATE usuarios SET chave_tipo = $1, chave_expira_em = $2 WHERE id = $3`,
      [tipo, expira_em, req.params.id]
    );
    return res.json({ ok: true, expira_em });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SERVIDORES GTA
  // ══════════════════════════════════════════════════════════════════════════

  // GET /admin/servidores — Listar servidores com modelos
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

  // POST /admin/servidores — Criar servidor
  router.post("/servidores", async (req, res) => {
    const { id, name, logo_url } = req.body;
    if (!id || !name) return res.status(400).json({ error: "id e name são obrigatórios" });

    try {
      await db.query(
        `INSERT INTO gta_servers (id, name, logo_url) VALUES ($1, $2, $3)`,
        [id, name, logo_url ?? null]
      );
      return res.status(201).json({ id, name, logo_url });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: "Servidor já existe" });
      return res.status(500).json({ error: "Erro interno" });
    }
  });

  // DELETE /admin/servidores/:id — Desativar servidor
  router.delete("/servidores/:id", async (req, res) => {
    await db.query(`UPDATE gta_servers SET ativo = FALSE WHERE id = $1`, [req.params.id]);
    return res.json({ ok: true });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // UPLOAD DE MODELOS (.pt)
  // ══════════════════════════════════════════════════════════════════════════

  // POST /admin/servidores/:serverId/modelos/upload
  // Recebe o ficheiro .pt em raw body, encripta e guarda no volume.
  router.post("/servidores/:serverId/modelos/upload", async (req, res) => {
    const { serverId } = req.params;
    const { version }  = req.query;

    if (!version) return res.status(400).json({ error: "?version= é obrigatório" });

    // Validar servidor existe
    const srvRes = await db.query(
      `SELECT id FROM gta_servers WHERE id = $1 LIMIT 1`, [serverId]
    );
    if (srvRes.rowCount === 0)
      return res.status(404).json({ error: "Servidor não encontrado" });

    try {
      // Ler body como Buffer
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const plainBuffer = Buffer.concat(chunks);

      if (plainBuffer.length === 0)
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

      // Actualizar DB — remover is_latest de versões anteriores
      await db.query(`UPDATE server_bots SET is_latest = FALSE WHERE server_id = $1`, [serverId]);
      const r = await db.query(
        `INSERT INTO server_bots (server_id, version, filename, sha256, size_bytes, is_latest)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id`,
        [serverId, version, filename, sha256, encryptedBuffer.length]
      );

      return res.status(201).json({
        id:       r.rows[0].id,
        version,
        filename,
        sha256,
        size_bytes: encryptedBuffer.length,
        is_latest:  true,
      });
    } catch (err) {
      console.error("Model upload error:", err);
      return res.status(500).json({ error: "Falha ao processar upload" });
    }
  });

  // DELETE /admin/servidores/:serverId/modelos/:modelId — Apagar modelo
  router.delete("/servidores/:serverId/modelos/:modelId", async (req, res) => {
    const r = await db.query(
      `DELETE FROM server_bots WHERE id = $1 AND server_id = $2 RETURNING filename`,
      [req.params.modelId, req.params.serverId]
    );
    if (r.rowCount === 0) return res.status(404).json({ error: "Modelo não encontrado" });

    const filename = r.rows[0].filename;
    const filePath = join(MODELS_DIR, req.params.serverId, filename);
    try { unlinkSync(filePath); } catch (_) { /* ignora se ficheiro já não existe */ }

    return res.json({ ok: true });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SESSÕES ATIVAS (Dashboard)
  // ══════════════════════════════════════════════════════════════════════════

  router.get("/sessoes", async (req, res) => {
    const { limit = 50, offset = 0, ativas_only } = req.query;
    const lim = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const where = ativas_only === "true" ? "WHERE s.fim_em IS NULL" : "";

    const r = await db.query(
      `SELECT s.id, s.inicio_em, s.fim_em, s.hwid, s.servidor,
              s.janela_processo, u.nome_utilizador, u.id AS utilizador_id,
              EXTRACT(EPOCH FROM COALESCE(s.fim_em, now()) - s.inicio_em)::int AS duracao_segundos,
              CASE WHEN s.fim_em IS NULL THEN 'ativa' ELSE 'concluida' END AS estado,
              COUNT(*) OVER() AS total
       FROM sessoes s
       JOIN usuarios u ON s.id_utilizador = u.id
       ${where}
       ORDER BY s.inicio_em DESC
       LIMIT $1 OFFSET $2`,
      [lim, off]
    );

    const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
    return res.json({ rows: r.rows.map(({ total: _t, ...rest }) => rest), total });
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
      [lim, off]
    );

    const total = r.rows.length > 0 ? parseInt(r.rows[0].total, 10) : 0;
    return res.json({ rows: r.rows.map(({ total: _t, ...rest }) => rest), total });
  });

  return router;
}
