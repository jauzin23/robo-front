import { Router } from "express";
import { rateLimiters } from "../middleware/rateLimiters.js";

export function updatesRoutes({ db }) {
  const router = Router();

  const GITHUB_PAT   = process.env.GITHUB_PAT;
  const GITHUB_OWNER = process.env.GITHUB_OWNER || "jauzin23";
  const GITHUB_REPO  = process.env.GITHUB_REPO  || "robo-front";

  // ── GET /updates/check ──────────────────────────────────────────────────────
  // O desktop Wails chama este endpoint no arranque para verificar se há nova versão.
  router.get("/check", rateLimiters.updatesCheck, async (req, res) => {
    try {
      if (!GITHUB_PAT) {
        return res.status(503).json({ error: "GITHUB_PAT não configurado no servidor" });
      }

      let release;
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

      if (ghRes.status === 404) {
        // Fallback: verificar a lista de releases caso não haja uma marcada como 'latest'
        const listRes = await fetch(
          `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=1`,
          {
            headers: {
              Authorization: `Bearer ${GITHUB_PAT}`,
              Accept:        "application/vnd.github+json",
              "X-GitHub-Api-Version": "2022-11-28",
            },
          }
        );
        if (listRes.ok) {
          const list = await listRes.json();
          if (Array.isArray(list) && list.length > 0) {
            release = list[0];
          }
        }
        if (!release) {
          return res.status(404).json({ error: "Nenhuma release encontrada no GitHub" });
        }
      } else if (!ghRes.ok) {
        const ghErr = await ghRes.text().catch(() => "");
        console.error(`[UPDATES_ERROR] GitHub API devolveu HTTP ${ghRes.status}: ${ghErr}`);
        return res.status(502).json({
          error: "Falha ao contactar GitHub Releases",
          status: ghRes.status,
          details: ghErr,
        });
      } else {
        release = await ghRes.json();
      }

      const assets = (release.assets ?? []).map(a => ({
        id:                   a.id,
        name:                 a.name,
        size:                 a.size,
        url:                  a.url,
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
  // Proxy seguro do download do asset no GitHub Release.
  router.get("/download", rateLimiters.updatesDownload, async (req, res) => {
    const { asset_id, asset_url } = req.query;

    let downloadUrl = "";
    if (asset_id) {
      downloadUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/assets/${asset_id}`;
    } else if (asset_url && typeof asset_url === "string" && asset_url.startsWith("https://api.github.com/repos/")) {
      downloadUrl = asset_url;
    } else {
      return res.status(400).json({ error: "asset_id ou asset_url válido é obrigatório" });
    }

    try {
      // 1. Obter redirecionamento do GitHub (manual redirect para não passar auth header para o S3)
      const ghRes = await fetch(downloadUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${GITHUB_PAT}`,
          Accept:        "application/octet-stream",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        redirect: "manual",
      });

      let streamRes;
      if (ghRes.status === 302 || ghRes.status === 301) {
        const s3Url = ghRes.headers.get("location");
        if (!s3Url) {
          return res.status(502).json({ error: "Redirecionamento sem location válido" });
        }
        streamRes = await fetch(s3Url);
      } else if (ghRes.ok) {
        streamRes = ghRes;
      } else {
        return res.status(502).json({ error: "Falha ao descarregar asset do GitHub" });
      }

      const filename = req.query.filename ? String(req.query.filename) : "VaiVarrer-Update.exe";
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      
      const contentLength = streamRes.headers.get("content-length");
      if (contentLength) {
        res.setHeader("Content-Length", contentLength);
      }

      if (!streamRes.body) {
        return res.status(502).json({ error: "Corpo da resposta vazio" });
      }

      const reader = streamRes.body.getReader();
      const pump = async () => {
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
