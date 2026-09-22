import { sha256Base64url, safeEqual } from "../crypto.js";

export async function storeRefreshToken({ db, jti, tipo, idSujeito, token, expiraEm }) {
  const digest = sha256Base64url(token);
  await db.query(
    `INSERT INTO tokens_refresh (jti, tipo, id_sujeito, digest, expira_em)
     VALUES ($1, $2, $3, $4, $5)`,
    [jti, tipo, idSujeito, digest, expiraEm],
  );
}

export async function revokeRefreshToken({ db, jti }) {
  await db.query(`UPDATE tokens_refresh SET revogado_em = now() WHERE jti = $1`, [jti]);
}

export async function isRefreshTokenValid({ db, jti, token, tipo, idSujeito, allowGrace = true, graceMs = 30_000 }) {
  const digest = sha256Base64url(token);
  const r = await db.query(
    `SELECT digest, expira_em, revogado_em
     FROM tokens_refresh
     WHERE jti = $1 AND tipo = $2 AND id_sujeito = $3
     LIMIT 1`,
    [jti, tipo, idSujeito],
  );
  if (r.rowCount !== 1) return { valid: false, reason: "not_found" };
  const row = r.rows[0];
  if (new Date(row.expira_em).getTime() <= Date.now()) return { valid: false, reason: "expired" };
  if (!safeEqual(row.digest, digest)) return { valid: false, reason: "digest_mismatch" };

  if (row.revogado_em) {
    if (allowGrace) {
      const revokedAt = new Date(row.revogado_em).getTime();
      if (Date.now() - revokedAt <= graceMs) {
        return { valid: true, withinGrace: true };
      }
    }
    return { valid: false, reason: "revoked" };
  }

  return { valid: true, withinGrace: false };
}

