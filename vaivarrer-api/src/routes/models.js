import { Router } from "express";
import { randomBytes, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { createReadStream, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { requireRole } from "../middleware/auth.js";
import { requireActiveLicense } from "../middleware/requireLicense.js";
import { rateLimiters } from "../middleware/rateLimiters.js";
import { verifyAccessToken } from "../auth/jwt.js";
import { getEnv } from "../env.js";
import { sendAdminAlert } from "../bot/index.js";

// ─── helpers ──────────────────────────────────────────────────────────────────

/**
 * Encripta um Buffer com AES-256-GCM usando uma chave one-time gerada aleatoriamente.
 * Retorna a chave, o nonce e o ciphertext (com authTag embutido no final).
 *
 * Formato do payload: [nonce 12B][ciphertext][authTag 16B]
 */
function encryptModel(plainBuffer) {
  const key = randomBytes(32); // 256-bit one-time key - diferente em CADA execução
  const nonce = randomBytes(12); // 96-bit nonce
  const cipher = createCipheriv("aes-256-gcm", key, nonce);

  const encrypted = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const payload = Buffer.concat([nonce, encrypted, authTag]);

  return {
    key_b64: key.toString("base64"),
    payload_b64: payload.toString("base64"),
  };
}

/**
 * Desencripta um Buffer encriptado para armazenamento em disco com AES-256-GCM.
 * Formato do buffer gravado pelo admin: [nonce 12B][ciphertext][authTag 16B]
 */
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

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

// ─── route factory ────────────────────────────────────────────────────────────

export function modelsRoutes({ db }) {
  const router = Router();
  const env = getEnv();
  const modelsDir = process.env.MODELS_DIR ?? "/data/models";

  // ── GET /models  ────────────────────────────────────────────────────────────
  // Lista servidores + bot mais recente de cada um (autenticado - clientes)
  router.get("/", rateLimiters.modelsList, requireRole("cliente"), requireActiveLicense({ db }), async (req, res) => {
    try {
      const result = await db.query(`
        SELECT
          s.id   AS server_id,
          s.name AS server_name,
          s.logo_url,
          b.id   AS bot_id,
          b.version,
          b.size_bytes
        FROM gta_servers s
        LEFT JOIN server_bots b
          ON s.id = b.server_id AND b.is_latest = TRUE
        WHERE s.ativo = TRUE
        ORDER BY s.name ASC
      `);

      return res.json(
        result.rows.map((r) => ({
          id: r.server_id,
          name: r.server_name,
          logo_url: r.logo_url,
          latest_bot: r.bot_id
            ? {
                id: r.bot_id,
                version: r.version,
                size_bytes: r.size_bytes,
              }
            : null,
        })),
      );
    } catch (err) {
      return res.status(500).json({ error: "Falha ao procurar servidores" });
    }
  });

  // ── POST /models/:serverId/session-payload  ─────────────────────────────────
  // Gera chave AES one-time, encripta o modelo e devolve tudo num payload único.
  // O bot Python recebe a chave + payload via stdin (nunca via disco).
  router.post(
    "/:serverId/session-payload",
    rateLimiters.modelPayload,
    requireRole("cliente"),
    async (req, res) => {
      const { serverId } = req.params;
      const { hwid } = req.body || {};

      try {
        // 1. Validar licença ativa e HWID
        const userRes = await db.query(
          `SELECT id, hwid, chave_expira_em AS expira_em, bloqueado
         FROM usuarios WHERE id = $1 LIMIT 1`,
          [req.auth.sub],
        );
        if (userRes.rowCount !== 1)
          return res.status(403).json({ error: "Utilizador não encontrado" });

        const user = userRes.rows[0];
        if (user.bloqueado)
          return res.status(403).json({
            error: "A tua conta/licença foi suspensa pelo administrador.",
            code: "ACCOUNT_SUSPENDED",
          });
        if (user.expira_em && new Date(user.expira_em).getTime() <= Date.now())
          return res.status(403).json({ error: "Licença expirada" });

        // Validação estrita de HWID do dispositivo
        if (hwid) {
          if (user.hwid && user.hwid !== hwid) {
            await sendAdminAlert(
              "🚨 TENTATIVA DE ACESSO COM HWID DIVERGENTE",
              `Um cliente tentou gerar o payload de execução com um HWID divergente do registado.`,
              [
                { name: "ID Utilizador", value: String(user.id), inline: true },
                { name: "Servidor GTA", value: String(serverId), inline: true },
                { name: "HWID Registado", value: `\`${user.hwid}\``, inline: false },
                { name: "HWID Recebido", value: `\`${hwid}\``, inline: false },
              ]
            ).catch(() => {});
            return res.status(403).json({ error: "Dispositivo de execução (HWID) não autorizado." });
          }
          if (!user.hwid) {
            await db.query(`UPDATE usuarios SET hwid = $1 WHERE id = $2`, [hwid, user.id]);
          }
        } else if (user.hwid) {
          return res.status(403).json({ error: "Identificador de hardware (HWID) em falta na requisição." });
        }

        // 2. Obter modelo mais recente para este servidor
        const botRes = await db.query(
          `SELECT filename, sha256
         FROM server_bots
         WHERE server_id = $1 AND is_latest = TRUE
         LIMIT 1`,
          [serverId],
        );
        if (botRes.rowCount !== 1)
          return res
            .status(404)
            .json({ error: "Nenhum modelo disponível para este servidor" });

        const bot = botRes.rows[0];
        const modelPath = join(modelsDir, serverId, bot.filename);

        if (!existsSync(modelPath))
          return res
            .status(404)
            .json({ error: "Ficheiro de modelo não encontrado no servidor" });

        // 3. Ler ficheiro encriptado em disco (já foi encriptado no upload)
        const { readFileSync } = await import("node:fs");
        const encryptedOnDisk = readFileSync(modelPath);

        // 4. Verificar integridade SHA256 do ficheiro armazenado
        if (bot.sha256) {
          const actual = sha256Hex(encryptedOnDisk);
          if (actual !== bot.sha256)
            return res
              .status(500)
              .json({ error: "Integridade do modelo falhou" });
        }

        // 5. Desencriptar do armazenamento em disco para obter os bytes originais do modelo (.pt)
        let plainModel;
        try {
          plainModel = decryptFromStorage(encryptedOnDisk);
        } catch (decErr) {
          // Caso o ficheiro em disco já seja .pt em bruto (legado)
          plainModel = encryptedOnDisk;
        }

        // 6. Gerar chave one-time por execução e encriptar para o cliente
        //    O ficheiro nunca é gravado descriptografado no cliente; vai em RAM via stdin
        const { key_b64, payload_b64 } = encryptModel(plainModel);

        // 7. Obter configuração de OCR do servidor (crop relativo + pré-processamento)
        //    Null se o servidor não tiver configuração definida ainda
        const serverOcrRes = await db.query(
          `SELECT ocr_config FROM gta_servers WHERE id = $1 LIMIT 1`,
          [serverId],
        );
        const ocr_config = serverOcrRes.rows[0]?.ocr_config ?? null;

        // 8. Responder - o desktop Go passa estes dados ao Python via stdin
        return res.json({
          session_key: key_b64, // chave AES-256 one-time (muda em CADA chamada)
          payload: payload_b64, // modelo encriptado com essa chave
          server_id: serverId,
          ocr_config,           // configuração de OCR por servidor (crop + preprocessing)
          expires_in: 300, // sugestão de TTL em memória: 5 minutos
        });
      } catch (err) {
        console.error("session-payload error:", err);
        return res.status(500).json({ error: "Erro interno ao gerar payload" });
      }
    },
  );

  // ── POST /models/:serverId/heartbeat  ───────────────────────────────────────
  // Suporta verificação contínua via chave+hwid ou via JWT.
  router.post("/:serverId/heartbeat", rateLimiters.heartbeat, async (req, res) => {
    let userId = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const decoded = verifyAccessToken(authHeader.slice("Bearer ".length));
        if (decoded.role === "cliente" && decoded.sub) {
          userId = decoded.sub;
        }
      } catch (_) {}
    }

    const { chave, hwid } = req.body || {};

    let userRes;
    if (userId) {
      userRes = await db.query(
        `SELECT id, hwid, chave_expira_em AS expira_em FROM usuarios WHERE id = $1 LIMIT 1`,
        [userId],
      );
    } else if (chave && typeof chave === "string" && chave.length >= 8) {
      userRes = await db.query(
        `SELECT id, hwid, chave_expira_em AS expira_em FROM usuarios WHERE chave = $1 LIMIT 1`,
        [chave],
      );
    } else {
      return res.status(401).json({ alive: false, reason: "unauthorized" });
    }

    if (userRes.rowCount !== 1)
      return res.status(403).json({ alive: false, reason: "user_not_found" });

    const user = userRes.rows[0];

    // Se HWID foi fornecido, validar compatibilidade
    if (hwid && user.hwid && user.hwid !== hwid) {
      return res.status(403).json({ alive: false, reason: "hwid_mismatch" });
    }

    // Validar expiração da licença
    if (user.expira_em && new Date(user.expira_em).getTime() <= Date.now())
      return res.status(403).json({ alive: false, reason: "license_expired" });

    // Verificar se existe ordem de paragem administrativa recente para este utilizador
    const stopCheck = await db.query(
      `SELECT s.id
       FROM sessoes s
       JOIN session_events se ON se.session_id = s.id
       WHERE s.id_utilizador = $1
         AND se.tipo = 'ADMIN_STOP'
         AND se.ts >= now() - INTERVAL '10 minutes'
       LIMIT 1`,
      [user.id],
    );
    if (stopCheck.rowCount > 0) {
      return res.status(403).json({
        alive: false,
        reason: "Sessão interrompida remotamente pelo Administrador.",
      });
    }

    return res.json({ alive: true });
  });

  return router;
}
