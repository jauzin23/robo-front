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
    const { nome_utilizador, discord_id } = req.body || {};

    const updates = [];
    const params = [req.auth.sub];

    if (nome_utilizador !== undefined) {
      if (typeof nome_utilizador !== "string" || nome_utilizador.trim().length < 2)
        return res.status(400).json({ error: "nome_utilizador must be at least 2 chars" });
      params.push(nome_utilizador.trim());
      updates.push(`nome_utilizador = $${params.length}`);
    }

    if (discord_id !== undefined) {
      const cleanDisc = discord_id && typeof discord_id === "string" && discord_id.trim() ? discord_id.trim() : null;
      params.push(cleanDisc);
      updates.push(`discord_id = $${params.length}`);
    }

    if (updates.length === 0)
      return res.status(400).json({ error: "Nada para atualizar" });

    updates.push("atualizado_em = now()");

    const r = await db.query(
      `UPDATE usuarios
       SET ${updates.join(", ")}
       WHERE id = $1
       RETURNING id, nome_utilizador, discord_id, hwid, criado_em, chave, chave_tipo, chave_expira_em AS expira_em`,
      params,
    );
    return res.json(r.rows[0]);
  });

  return router;
}
