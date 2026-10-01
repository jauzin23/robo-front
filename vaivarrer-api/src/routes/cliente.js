import { Router } from "express";
import { requireRole } from "../middleware/auth.js";
import { requireActiveLicense } from "../middleware/requireLicense.js";

export function clienteRoutes({ db }) {
  const router = Router();
  router.use(requireRole("cliente"));
  router.use(requireActiveLicense({ db }));

  router.get("/me", async (req, res) => {
    const r = await db.query(
      `SELECT id, nome_utilizador, discord_id, hwid, criado_em,
              chave, chave_tipo, chave_expira_em AS expira_em
       FROM usuarios
       WHERE id = $1
       LIMIT 1`,
      [req.auth.sub],
    );
    if (r.rowCount !== 1) return res.status(404).json({ error: "Utilizador não encontrado" });
    return res.json(r.rows[0]);
  });

  router.patch("/perfil", async (req, res) => {
    if (req.body && ("discord_id" in req.body || "id" in req.body)) {
      return res.status(403).json({
        error: "Não é permitido alterar o ID de utilizador. Contacte um administrador.",
      });
    }

    const { nome_utilizador } = req.body || {};

    if (nome_utilizador === undefined) {
      return res.status(400).json({ error: "Nada para atualizar" });
    }

    if (typeof nome_utilizador !== "string" || nome_utilizador.trim().length < 2) {
      return res.status(400).json({ error: "nome_utilizador deve ter pelo menos 2 caracteres" });
    }

    const r = await db.query(
      `UPDATE usuarios
       SET nome_utilizador = $2, atualizado_em = now()
       WHERE id = $1
       RETURNING id, nome_utilizador, discord_id, hwid, criado_em, chave, chave_tipo, chave_expira_em AS expira_em`,
      [req.auth.sub, nome_utilizador.trim()],
    );
    if (r.rowCount !== 1) return res.status(404).json({ error: "Utilizador não encontrado" });
    return res.json(r.rows[0]);
  });

  return router;
}
