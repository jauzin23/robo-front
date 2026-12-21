import { pipeline } from "node:stream/promises";
import { Router } from "express";
import { rateLimiters } from "../middleware/rateLimiters.js";

function normalizeVersion(v) {
  if (!v || typeof v !== "string") return "";
  return v.trim().replace(/^v/i, "");
}

function compareSemver(remote, local) {
  const r = normalizeVersion(remote);
  const l = normalizeVersion(local);
  if (!r || r === l) return 0;

  const rParts = r.split(".").map((n) => parseInt(n, 10) || 0);
  const lParts = l.split(".").map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(rParts.length, lParts.length);

  for (let i = 0; i < maxLen; i++) {
    const rVal = rParts[i] || 0;
    const lVal = lParts[i] || 0;
    if (rVal > lVal) return 1;
    if (rVal < lVal) return -1;
  }
  return 0;
}

async function streamAsset(res, downloadUrl, token, defaultFilename) {
  const ghRes = await fetch(downloadUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/octet-stream",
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

  if (!streamRes.ok) return res.sendStatus(502);
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${defaultFilename}"`);

  const contentLength = streamRes.headers.get("content-length");
  if (contentLength) {
    res.setHeader("Content-Length", contentLength);
  }

  if (!streamRes.body) {
    return res.status(502).json({ error: "Corpo da resposta vazio" });
  }

  // Apply backpressure when a slow client downloads a complete desktop bundle.
  try {
    await pipeline(streamRes.body, res);
  } catch (error) {
    if (!res.destroyed) res.destroy(error);
  }
}

export function updatesRoutes({ db }) {
  const router = Router();

  const GITHUB_PAT = process.env.GITHUB_PAT;
  const GITHUB_OWNER = process.env.GITHUB_OWNER || "jauzin23";
  const GITHUB_REPO = process.env.GITHUB_REPO || "robo-front";

  async function getLatestRelease() {
    let release;
    const ghRes = await fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      {
        headers: {
          Authorization: `Bearer ${GITHUB_PAT}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }
    );

    if (ghRes.status === 404) {
      const listRes = await fetch(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=1`,
        {
          headers: {
            Authorization: `Bearer ${GITHUB_PAT}`,
            Accept: "application/vnd.github+json",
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
    } else if (ghRes.ok) {
      release = await ghRes.json();
    }
    return release;
  }

  // ── GET /updates/check ──────────────────────────────────────────────────────
  router.get("/check", rateLimiters.updatesCheck, async (req, res) => {
    try {
      if (!GITHUB_PAT) {
        return res.status(503).json({ error: "GITHUB_PAT não configurado no servidor" });
      }

      const release = await getLatestRelease();
      if (!release) {
        return res.status(404).json({ error: "Nenhuma release encontrada no GitHub" });
      }

      const remoteVer = release.tag_name || "";
      const currentVer = req.query.current;

      // Se a versão do cliente já for igual ou mais recente, retorna 204 No Content
      if (currentVer && compareSemver(remoteVer, currentVer) <= 0) {
        return res.status(204).end();
      }

      const assets = (release.assets ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        size: a.size,
        url: a.url,
        browser_download_url: a.browser_download_url,
      }));

      const shaAsset = (release.assets ?? []).find(
        (a) => a.name.toUpperCase() === "SHA256SUMS" || a.name.toLowerCase() === "checksums.txt"
      );

      return res.json({
        version: release.tag_name,
        name: release.name,
        body: release.body,
        published: release.published_at,
        sha256_asset_id: shaAsset ? shaAsset.id : null,
        assets,
      });
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao verificar updates" });
    }
  });

  // ── GET /updates/download ────────────────────────────────────────────────────
  router.get("/download", rateLimiters.updatesDownload, async (req, res) => {
    try {
      if (!GITHUB_PAT) {
        return res.status(503).json({ error: "GITHUB_PAT não configurado no servidor" });
      }

      let { asset_id, asset_url, filename } = req.query;

      // Se não especificou asset_id, procura automaticamente o binário bare do Wails
      if (!asset_id && !asset_url) {
        const release = await getLatestRelease();
        if (!release || !release.assets) {
          return res.status(404).json({ error: "Release ou assets não encontrados" });
        }
        const binaryAsset = release.assets.find(
          (a) =>
            a.name.toLowerCase() === "vaivarrer-windows-amd64.exe" ||
            a.name.toLowerCase() === "vaivarrer.exe"
        );
        if (!binaryAsset) {
          return res.status(404).json({ error: "Binário da aplicação não encontrado nos assets" });
        }
        asset_id = binaryAsset.id;
        filename = filename || binaryAsset.name;
      }

      let downloadUrl = "";
      if (asset_id) {
        downloadUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/assets/${asset_id}`;
      } else if (asset_url && typeof asset_url === "string" && asset_url.startsWith("https://api.github.com/repos/")) {
        downloadUrl = asset_url;
      } else {
        return res.status(400).json({ error: "asset_id ou asset_url válido é obrigatório" });
      }

      const targetFilename = filename ? String(filename) : "vaivarrer-windows-amd64.exe";
      return await streamAsset(res, downloadUrl, GITHUB_PAT, targetFilename);
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao descarregar atualização" });
    }
  });

  // ── GET /updates/sha256 ──────────────────────────────────────────────────────
  router.get("/sha256", rateLimiters.updatesCheck, async (req, res) => {
    try {
      if (!GITHUB_PAT) {
        return res.status(503).json({ error: "GITHUB_PAT não configurado no servidor" });
      }

      const release = await getLatestRelease();
      if (!release || !release.assets) {
        return res.status(404).json({ error: "Nenhuma release encontrada" });
      }

      const shaAsset = release.assets.find(
        (a) => a.name.toUpperCase() === "SHA256SUMS" || a.name.toLowerCase() === "checksums.txt"
      );

      if (!shaAsset) {
        return res.status(404).json({ error: "Ficheiro SHA256SUMS não encontrado na release" });
      }

      const downloadUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/assets/${shaAsset.id}`;
      return await streamAsset(res, downloadUrl, GITHUB_PAT, "SHA256SUMS");
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao obter SHA256" });
    }
  });

  // ── GET /updates/installer ───────────────────────────────────────────────────
  router.get("/installer", rateLimiters.updatesInstaller, async (req, res) => {
    try {
      if (!GITHUB_PAT) {
        return res.status(503).json({ error: "GITHUB_PAT não configurado no servidor" });
      }

      const release = await getLatestRelease();
      if (!release || !release.assets) {
        return res.status(404).json({ error: "Nenhuma release encontrada no GitHub" });
      }

      const installerAsset = release.assets.find((a) =>
        /^VaiVarrer-Setup-.*\.exe$/i.test(a.name)
      );

      if (!installerAsset) {
        return res.status(404).json({ error: "Instalador da aplicação não encontrado nos assets" });
      }

      const downloadUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/assets/${installerAsset.id}`;
      return await streamAsset(res, downloadUrl, GITHUB_PAT, installerAsset.name);
    } catch (err) {
      return res.status(500).json({ error: "Erro interno ao descarregar instalador" });
    }
  });

  return router;
}
