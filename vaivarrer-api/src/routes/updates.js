import { Router } from "express";
import { requireRole } from "../middleware/auth.js";

export function updatesRoutes({ db }) {
  const router = Router();

  const GITHUB_PAT   = process.env.GITHUB_PAT;
  const GITHUB_OWNER = process.env.GITHUB_OWNER;
  const GITHUB_REPO  = process.env.GITHUB_REPO;

  // ── GET /updates/check ──────────────────────────────────────────────────────
  // O desktop Wails chama este endpoint para verificar se há nova versão.
  // Responde com a info do latest GitHub Release (proxy autenticado).
  router.get("/check", requireRole("cliente"), async (req, res) => {
    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
        {
          headers: {
            Authorization: `Bearer ${GITHUB_PAT}`,
            Accept:        "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
        }
      );

      if (!ghRes.ok) {
        return res.status(502).json({ error: "Falha ao contactar GitHub" });
      }

      const release = await ghRes.json();

      const assets = (release.assets ?? []).map(a => ({
        name:                 a.name,
        size:                 a.size,
        browser_download_url: a.browser_download_url,
      }));

      return res.json({
        version:    release.tag_name,                         // ex: "v1.2.3"
        name:       release.name,
        body:       release.body,                             // changelog / release notes
        published:  release.published_at,
        assets,
      });
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao verificar updates" });
    }
  });

  // ── GET /updates/download ────────────────────────────────────────────────────
  // Proxy autenticado do download do asset no GitHub Release privado.
  // O cliente só chega aqui com access token válido.
  router.get("/download", requireRole("cliente"), async (req, res) => {
    const { asset_url } = req.query;

    if (!asset_url || typeof asset_url !== "string") {
      return res.status(400).json({ error: "asset_url é obrigatório" });
    }

    // Validar que o URL é do GitHub
    if (!asset_url.startsWith("https://api.github.com/repos/")) {
      return res.status(400).json({ error: "URL inválido" });
    }

    try {
      const ghRes = await fetch(asset_url, {
        headers: {
          Authorization: `Bearer ${GITHUB_PAT}`,
          Accept:        "application/octet-stream",
        },
        redirect: "follow",
      });

      if (!ghRes.ok) {
        return res.status(502).json({ error: "Falha ao descarregar asset do GitHub" });
      }

      res.setHeader("Content-Type",        "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${req.query.filename ?? "update.exe"}"`);
      if (ghRes.headers.get("content-length")) {
        res.setHeader("Content-Length", ghRes.headers.get("content-length"));
      }

      const reader = ghRes.body.getReader();
      const pump   = async () => {
        const { done, value } = await reader.read();
        if (done) { res.end(); return; }
        res.write(Buffer.from(value));
        return pump();
      };
      await pump();
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao fazer proxy do download" });
    }
  });

  return router;
}
