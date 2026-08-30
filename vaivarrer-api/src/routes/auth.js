import { Router } from "express";
import crypto from "crypto";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../auth/jwt.js";
import { isRefreshTokenValid, revokeRefreshToken, storeRefreshToken } from "../auth/refresh-store.js";
import { sendAdminAlert } from "../bot/index.js";

function parseClienteBody(body) {
  const chave = body?.chave;
  const hwid = body?.hwid;
  if (typeof chave !== "string" || chave.length < 8)
    throw Object.assign(new Error("chave must be at least 8 chars"), { status: 400 });
  return { chave, hwid };
}

export function authRoutes({ db, isProd, limiterAuth }) {
  const router = Router();

  router.post("/cliente/login", limiterAuth, async (req, res) => {
    let body;
    try { body = parseClienteBody(req.body); }
    catch (e) { return res.status(400).json({ error: e.message }); }

    const r = await db.query(
      `SELECT id, hwid, chave_expira_em AS expira_em FROM usuarios WHERE chave = $1 LIMIT 1`,
      [body.chave],
    );
    if (r.rowCount !== 1) return res.status(401).json({ error: "Chave de licença não encontrada ou inválida." });
    const row = r.rows[0];

    // HWID Check
    if (body.hwid) {
      if (row.hwid && row.hwid !== body.hwid) {
        await sendAdminAlert(
          "🚨 CONFLITO DE HWID DETETADO",
          `Um utilizador tentou aceder com uma chave já vinculada a outro computador.`,
          [
            { name: "Chave", value: `\`${body.chave}\``, inline: true },
            { name: "ID Utilizador", value: row.id, inline: true },
            { name: "HWID Registado", value: `\`${row.hwid}\``, inline: false },
            { name: "HWID Tentativa", value: `\`${body.hwid}\``, inline: false },
          ]
        );
        return res.status(403).json({ error: "Esta chave já está vinculada a outro computador." });
      }
      if (!row.hwid) {
        await db.query(`UPDATE usuarios SET hwid = $1 WHERE id = $2`, [body.hwid, row.id]);
      }
    }
    if (row.expira_em && new Date(row.expira_em).getTime() <= Date.now())
      return res.status(403).json({ error: "A tua licença expirou. Por favor, renova a subscrição." });

    const accessToken = signAccessToken({ sub: row.id, role: "cliente" });
    const jti = crypto.randomUUID();
    const refreshToken = signRefreshToken({ sub: row.id, role: "cliente", jti }, "100y");
    await storeRefreshToken({
      db, jti, tipo: "cliente", idSujeito: row.id, token: refreshToken,
      expiraEm: new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000),
    });
    res.cookie("refresh_token", refreshToken, { httpOnly: true, sameSite: "lax", secure: isProd, path: "/" });
    if (req.headers["x-refresh-in-body"] === "1") return res.json({ accessToken, refreshToken });
    return res.json({ accessToken });
  });

  router.post("/license/verify", async (req, res) => {
    const { chave, hwid } = req.body;
    if (typeof chave !== "string" || chave.length < 8)
      return res.status(400).json({ allowed: false, reason: "invalid_request" });
    
    const r = await db.query(
      `SELECT id, hwid, chave_expira_em AS expira_em FROM usuarios WHERE chave = $1 LIMIT 1`,
      [chave],
    );
    if (r.rowCount !== 1) return res.status(401).json({ allowed: false, reason: "invalid_key" });
    const row = r.rows[0];

    // HWID Check for License Verify (Python Bot)
    if (hwid) {
      if (row.hwid && row.hwid !== hwid) {
        await sendAdminAlert(
          "🚨 TENTATIVA DE ACESSO (BOT)",
          `O bot tentou verificar uma licença com HWID divergente.`,
          [
            { name: "Chave", value: `\`${chave}\``, inline: true },
            { name: "ID Utilizador", value: row.id, inline: true },
            { name: "HWID Registado", value: `\`${row.hwid}\``, inline: false },
            { name: "HWID Tentativa", value: `\`${hwid}\``, inline: false },
          ]
        );
        return res.status(403).json({ allowed: false, reason: "hwid_mismatch" });
      }
      if (!row.hwid) {
        await db.query(`UPDATE usuarios SET hwid = $1 WHERE id = $2`, [hwid, row.id]);
      }
    }

    if (row.expira_em && new Date(row.expira_em).getTime() <= Date.now())
      return res.status(403).json({ allowed: false, reason: "expired_key" });
    return res.json({ allowed: true });
  });

  router.post("/refresh", async (req, res) => {
    const bearer = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const token =
      req.cookies?.refresh_token ||
      (bearer.startsWith("Bearer ") ? bearer.slice("Bearer ".length) : undefined);
    if (!token) return res.status(401).json({ error: "Sem refresh token" });

    let parsed;
    try { parsed = verifyRefreshToken(token); }
    catch { return res.status(401).json({ error: "Refresh inválido" }); }

    const valid = await isRefreshTokenValid({ db, jti: parsed.jti, token, tipo: parsed.role, idSujeito: parsed.sub });
    if (!valid) return res.status(401).json({ error: "Refresh inválido" });

    await revokeRefreshToken({ db, jti: parsed.jti });
    const newJti = crypto.randomUUID();
    const accessToken = signAccessToken({ sub: parsed.sub, role: parsed.role });
    const refreshToken = signRefreshToken({ sub: parsed.sub, role: parsed.role, jti: newJti }, "100y");
    await storeRefreshToken({
      db, jti: newJti, tipo: parsed.role, idSujeito: parsed.sub, token: refreshToken,
      expiraEm: new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000),
    });
    res.cookie("refresh_token", refreshToken, { httpOnly: true, sameSite: "lax", secure: isProd, path: "/" });
    if (req.headers["x-refresh-in-body"] === "1") return res.json({ accessToken, refreshToken });
    return res.json({ accessToken });
  });

  router.post("/logout", async (req, res) => {
    const token = req.cookies?.refresh_token;
    if (token) {
      try {
        const parsed = verifyRefreshToken(token);
        await revokeRefreshToken({ db, jti: parsed.jti });
      } catch {}
    }
    res.clearCookie("refresh_token", { path: "/" });
    return res.json({ ok: true });
  });

  return router;
}
