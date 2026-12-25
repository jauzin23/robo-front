import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { writeFile, readFile, mkdir, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, extname } from "node:path";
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
  const masterKey = Buffer.from(createHash("sha256").update(secret).digest()); // 32 bytes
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
  const masterKey = Buffer.from(createHash("sha256").update(secret).digest()); // 32 bytes
  const nonce = encryptedBuffer.subarray(0, 12);
  const authTag = encryptedBuffer.subarray(encryptedBuffer.length - 16);
  const ciphertext = encryptedBuffer.subarray(12, encryptedBuffer.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", masterKey, nonce);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function adminServers(router, db) {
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
      await mkdir(logosDir, { recursive: true });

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
      await writeFile(filePath, buffer);

      const publicUrl = `/uploads/logos/${safeFilename}`;
      return res.status(201).json({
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
      return res.status(201).json({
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
            await unlink(join(MODELS_DIR, id, b.filename));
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
      await mkdir(serverDir, { recursive: true });

      const filename = `model-${version}-${Date.now()}.enc`;
      const filePath = join(serverDir, filename);
      await writeFile(filePath, encryptedBuffer);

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
      await unlink(filePath);
    } catch (_) {
      /* ignora se ficheiro já não existe */
    }

    return res.json({ ok: true });
  });

  // GET /admin/servidores/:serverId/modelos/:modelId/download - Descarregar modelo desencriptado (.onnx ou .pt)
  router.get(
    "/servidores/:serverId/modelos/:modelId/download",
    async (req, res) => {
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
          return res
            .status(404)
            .json({
              error: "Ficheiro binário não encontrado no armazenamento",
            });
        }

        const encryptedBuffer = await readFile(filePath);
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

        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${downloadFilename}"`,
        );
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("Content-Length", decryptedBuffer.length);
        res.setHeader(
          "Cache-Control",
          "no-store, no-cache, must-revalidate, private",
        );
        return res.send(decryptedBuffer);
      } catch (err) {
        console.error("Erro ao descarregar modelo:", err);
        return res
          .status(500)
          .json({ error: "Falha ao desencriptar e descarregar modelo" });
      }
    },
  );
}
