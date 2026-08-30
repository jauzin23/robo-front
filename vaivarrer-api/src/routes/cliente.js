import { Router } from "express";
import { requireRole } from "../middleware/auth.js";

export function clienteRoutes({ db }) {
  const router = Router();
  router.use(requireRole("cliente"));

  router.get("/me", async (req, res) => {
    const r = await db.query(
      `SELECT id, nome_utilizador, hwid, pais, fuso_horario, criado_em,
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
    const pais = req.body?.pais ?? null;
    const fuso_horario = req.body?.fuso_horario ?? null;

    if (nome_utilizador !== null && (typeof nome_utilizador !== "string" || nome_utilizador.length < 2))
      return res.status(400).json({ error: "nome_utilizador must be at least 2 chars" });
    if (pais !== null && (typeof pais !== "string" || pais.length < 2))
      return res.status(400).json({ error: "pais must be at least 2 chars" });
    if (fuso_horario !== null && (typeof fuso_horario !== "string" || fuso_horario.length < 2))
      return res.status(400).json({ error: "fuso_horario must be at least 2 chars" });

    if (!nome_utilizador && !pais && !fuso_horario)
      return res.status(400).json({ error: "Nada para atualizar" });

    const r = await db.query(
      `UPDATE usuarios
       SET nome_utilizador = COALESCE($2, nome_utilizador),
           pais = COALESCE($3, pais),
           fuso_horario = COALESCE($4, fuso_horario),
           atualizado_em = now()
       WHERE id = $1
       RETURNING id, nome_utilizador, hwid, pais, fuso_horario, criado_em`,
      [req.auth.sub, nome_utilizador, pais, fuso_horario],
    );
    return res.json(r.rows[0]);
  });

  return router;
}
