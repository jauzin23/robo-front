/**
 * Middleware para validar que o utilizador autenticado (role: "cliente")
 * possui uma licença ativa e não expirada.
 * Se expirada ou revogada, encerra sessões ativas e devolve 403 LICENSE_EXPIRED.
 */
export function requireActiveLicense({ db }) {
  return async (req, res, next) => {
    // Apenas utilizadores com papel 'cliente' requerem validação de licença
    if (!req.auth || req.auth.role !== "cliente") {
      return next();
    }

    const userId = req.auth.sub;
    if (!userId) {
      return res.status(401).json({ error: "Sessão inválida", code: "INVALID_SESSION" });
    }

    try {
      const r = await db.query(
        `SELECT id, chave_tipo, chave_expira_em AS expira_em, bloqueado
         FROM usuarios
         WHERE id = $1
         LIMIT 1`,
        [userId],
      );

      if (r.rowCount === 0) {
        return res.status(401).json({ error: "Utilizador não encontrado", code: "USER_NOT_FOUND" });
      }

      const user = r.rows[0];

      if (user.bloqueado) {
        return res.status(403).json({
          error: "A tua conta/licença foi suspensa pelo administrador.",
          code: "ACCOUNT_SUSPENDED",
        });
      }

      // Se não for vitalícia e a data de expiração tiver passado
      if (user.chave_tipo !== "vitalicio" && user.expira_em) {
        const expDate = new Date(user.expira_em);
        if (expDate.getTime() <= Date.now()) {
          // Encerrar imediatamente eventuais sessões abertas deste utilizador
          await db.query(
            `UPDATE sessoes SET fim_em = now() WHERE id_utilizador = $1 AND fim_em IS NULL`,
            [userId],
          );

          return res.status(403).json({
            error: "A tua licença expirou. Por favor, renova a subscrição.",
            code: "LICENSE_EXPIRED",
            expira_em: user.expira_em,
          });
        }
      }

      return next();
    } catch (err) {
      console.error("Erro no middleware requireActiveLicense:", err);
      return res.status(500).json({ error: "Erro interno ao validar estado da licença" });
    }
  };
}
