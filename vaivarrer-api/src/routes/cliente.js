import { Router } from "express";
import { requireRole } from "../middleware/auth.js";
import { requireActiveLicense } from "../middleware/requireLicense.js";

export function clienteRoutes({ db }) {
  const router = Router();
  router.use(requireRole("cliente"));
  router.use(requireActiveLicense({ db }));

  router.get("/me", async (req, res) => {
    const r = await db.query(
      `SELECT id, nome_utilizador, hwid, criado_em,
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
    const nome_utilizador = req.body?.nome_utilizador ?? null;

    if (nome_utilizador !== null && (typeof nome_utilizador !== "string" || nome_utilizador.trim().length < 2))
      return res.status(400).json({ error: "nome_utilizador must be at least 2 chars" });

    if (!nome_utilizador)
      return res.status(400).json({ error: "Nada para atualizar" });

    const r = await db.query(
      `UPDATE usuarios
       SET nome_utilizador = COALESCE($2, nome_utilizador),
           atualizado_em = now()
       WHERE id = $1
       RETURNING id, nome_utilizador, hwid, criado_em`,
      [req.auth.sub, nome_utilizador.trim()],
    );
    return res.json(r.rows[0]);
  });

  return router;
}
