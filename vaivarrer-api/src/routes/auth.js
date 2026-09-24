import { Router } from "express";
import crypto from "crypto";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../auth/jwt.js";
import { isRefreshTokenValid, revokeRefreshToken, storeRefreshToken } from "../auth/refresh-store.js";
import { rateLimiters } from "../middleware/rateLimiters.js";

function parseClienteBody(body) {
  const chave = body?.chave;
  const hwid = body?.hwid;
  if (typeof chave !== "string" || chave.length < 8)
    throw Object.assign(new Error("chave must be at least 8 chars"), { status: 400 });
  return { chave, hwid };
}

export function authRoutes({ db, isProd, limiterAuth: customLimiterAuth, limiterVerify: customLimiterVerify }) {
  const router = Router();
  const limiterAuth = customLimiterAuth ?? rateLimiters.auth;
  const limiterVerify = customLimiterVerify ?? rateLimiters.verify;
  const limiterRefresh = rateLimiters.refresh;

  router.post("/cliente/login", limiterAuth, async (req, res) => {
    let body;
    try { body = parseClienteBody(req.body); }
    catch (e) { return res.status(400).json({ error: e.message }); }

    const r = await db.query(
      `SELECT id, hwid, chave_expira_em AS expira_em, bloqueado FROM usuarios WHERE chave = $1 LIMIT 1`,
      [body.chave],
    );
    if (r.rowCount !== 1) return res.status(401).json({ error: "Chave de licença não encontrada ou inválida." });
    const row = r.rows[0];

    if (row.bloqueado) {
      return res.status(403).json({
        error: "A tua conta/licença foi suspensa pelo administrador.",
        code: "ACCOUNT_SUSPENDED",
      });
    }

    // HWID Check
    if (body.hwid) {
      if (row.hwid && row.hwid !== body.hwid) {
        await db.query(
          `INSERT INTO incidentes_seguranca (tipo, id_utilizador, chave, hwid_registado, hwid_tentativa, detalhes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            "HWID_MISMATCH",
            row.id,
            body.chave,
            row.hwid,
            body.hwid,
            JSON.stringify({ ip: req.ip, user_agent: req.headers["user-agent"], origem: "desktop_login" }),
          ],
        ).catch((err) => console.error("Erro ao registar incidente de seguranca:", err));

        return res.status(403).json({ error: "Esta chave já está vinculada a outro computador." });
      }
      if (!row.hwid) {
        await db.query(`UPDATE usuarios SET hwid = $1 WHERE id = $2`, [body.hwid, row.id]);
      }
    }
    if (row.expira_em && new Date(row.expira_em).getTime() <= Date.now())
      return res.status(403).json({
        error: "A tua licença expirou. Por favor, renova a subscrição.",
        code: "LICENSE_EXPIRED",
      });

    const accessToken = signAccessToken({ sub: row.id, role: "cliente" });
    const jti = crypto.randomUUID();
    const refreshToken = signRefreshToken({ sub: row.id, role: "cliente", jti }, "30d");
    await storeRefreshToken({
      db, jti, tipo: "cliente", idSujeito: row.id, token: refreshToken,
      expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    res.cookie("refresh_token", refreshToken, { httpOnly: true, sameSite: "lax", secure: isProd, path: "/" });
    if (req.headers["x-refresh-in-body"] === "1") return res.json({ accessToken, refreshToken });
    return res.json({ accessToken });
  });

  router.post("/license/verify", limiterVerify, async (req, res) => {
    const { chave, hwid } = req.body;
    if (typeof chave !== "string" || chave.length < 8)
      return res.status(400).json({ allowed: false, reason: "invalid_request" });
    
    const r = await db.query(
      `SELECT id, hwid, chave_expira_em AS expira_em, bloqueado FROM usuarios WHERE chave = $1 LIMIT 1`,
      [chave],
    );
    if (r.rowCount !== 1) return res.status(401).json({ allowed: false, reason: "invalid_key" });
    const row = r.rows[0];

    if (row.bloqueado) {
      return res.status(403).json({ allowed: false, reason: "account_suspended" });
    }

    // HWID Check for License Verify (Python Bot)
    if (hwid) {
      if (row.hwid && row.hwid !== hwid) {
        await db.query(
          `INSERT INTO incidentes_seguranca (tipo, id_utilizador, chave, hwid_registado, hwid_tentativa, detalhes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            "HWID_MISMATCH",
            row.id,
            chave,
            row.hwid,
            hwid,
            JSON.stringify({ ip: req.ip, user_agent: req.headers["user-agent"], origem: "bot_verify" }),
          ],
        ).catch((err) => console.error("Erro ao registar incidente de seguranca:", err));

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

  router.post("/refresh", limiterRefresh, async (req, res) => {
    const bearer = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const token =
      req.cookies?.refresh_token ||
      (bearer.startsWith("Bearer ") ? bearer.slice("Bearer ".length) : undefined);
    if (!token) return res.status(401).json({ error: "Sem refresh token" });

    let parsed;
    try { parsed = verifyRefreshToken(token); }
    catch { return res.status(401).json({ error: "Refresh inválido" }); }

    const tokenStatus = await isRefreshTokenValid({
      db,
      jti: parsed.jti,
      token,
      tipo: parsed.role,
      idSujeito: parsed.sub,
      allowGrace: true,
      graceMs: 30_000,
    });
    if (!tokenStatus?.valid) return res.status(401).json({ error: "Refresh inválido" });

    // Se for cliente, validar se a licença continua ativa e não expirou/foi revogada
    if (parsed.role === "cliente") {
      const userRes = await db.query(
        `SELECT id, chave_tipo, chave_expira_em AS expira_em, bloqueado
         FROM usuarios WHERE id = $1 LIMIT 1`,
        [parsed.sub],
      );
      if (userRes.rowCount !== 1) {
        await revokeRefreshToken({ db, jti: parsed.jti });
        return res.status(401).json({ error: "Utilizador não encontrado", code: "USER_NOT_FOUND" });
      }

      const user = userRes.rows[0];

      if (user.bloqueado) {
        await revokeRefreshToken({ db, jti: parsed.jti });
        res.clearCookie("refresh_token", { path: "/" });
        return res.status(403).json({
          error: "A tua conta/licença foi suspensa pelo administrador.",
          code: "ACCOUNT_SUSPENDED",
        });
      }

      if (user.chave_tipo !== "vitalicio" && user.expira_em && new Date(user.expira_em).getTime() <= Date.now()) {
        // Licença expirada: revogar todos os refresh tokens deste utilizador e fechar sessões
        await db.query(
          `UPDATE tokens_refresh SET revogado_em = now() WHERE id_sujeito = $1 AND revogado_em IS NULL`,
          [parsed.sub],
        );
        await db.query(
          `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
          [parsed.sub],
        );
        res.clearCookie("refresh_token", { path: "/" });
        return res.status(403).json({
          error: "A tua licença expirou. Por favor, renova a subscrição.",
          code: "LICENSE_EXPIRED",
        });
      }
    }

    if (!tokenStatus.withinGrace) {
      await revokeRefreshToken({ db, jti: parsed.jti });
    }
    const newJti = crypto.randomUUID();
    const accessToken = signAccessToken({ sub: parsed.sub, role: parsed.role });
    const refreshToken = signRefreshToken({ sub: parsed.sub, role: parsed.role, jti: newJti }, "30d");
    await storeRefreshToken({
      db, jti: newJti, tipo: parsed.role, idSujeito: parsed.sub, token: refreshToken,
      expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    res.cookie("refresh_token", refreshToken, { httpOnly: true, sameSite: "lax", secure: isProd, path: "/" });
    if (req.headers["x-refresh-in-body"] === "1") return res.json({ accessToken, refreshToken });
    return res.json({ accessToken });
  });

  router.post("/logout", async (req, res) => {
    const bearer = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const token =
      req.cookies?.refresh_token ||
      (bearer.startsWith("Bearer ") ? bearer.slice("Bearer ".length) : undefined);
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
