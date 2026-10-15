export function getApiUrl(): string {
  // 1. Override manual guardado em localStorage pelo utilizador
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("admin_api_url");
      if (saved && saved.trim()) {
        return saved.trim().replace(/\/$/, "");
      }
    } catch {}
  }

  // 2. Variável de ambiente NEXT_PUBLIC_API_URL fornecida no build/runtime
  if (process.env.NEXT_PUBLIC_API_URL && process.env.NEXT_PUBLIC_API_URL.trim()) {
    return process.env.NEXT_PUBLIC_API_URL.trim().replace(/\/$/, "");
  }

  // 3. Resolução dinâmica no browser quando alojado em subdomínios de produção:
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;

    // Se a página estiver a ser acedida ex: "https://admin.exemplo.com",
    // assume que a API está em "https://vaivarrer.exemplo.com"
    if (hostname.startsWith("admin.")) {
      return `${protocol}//${hostname.replace(/^admin\./, "vaivarrer.")}`;
    }

    const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname);
    const isIpv6 = hostname.includes(":") || hostname.startsWith("[");
    const isLocalOrIp = hostname === "localhost" || hostname === "127.0.0.1" || isIpv4 || isIpv6;

    if (!isLocalOrIp) {
      const parts = hostname.split(".");
      if (parts.length >= 2) {
        const baseDomain = parts.slice(-2).join(".");
        return `${protocol}//vaivarrer.${baseDomain}`;
      }
    }
  }

  // 4. Fallback padrão da API de produção VaiVarrer
  return "https://vaivarrer.jauzin23.com";
}

export function setManualApiUrl(url: string | null) {
  if (typeof window !== "undefined") {
    try {
      if (url && url.trim()) {
        localStorage.setItem("admin_api_url", url.trim().replace(/\/$/, ""));
      } else {
        localStorage.removeItem("admin_api_url");
      }
    } catch {}
  }
}

async function extractErrorMessage(res: Response): Promise<string> {
  const errText = await res.text();
  if (!errText) return `Erro HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(errText);
    if (parsed.error && typeof parsed.error === "string") return parsed.error;
    if (parsed.message && typeof parsed.message === "string") return parsed.message;
  } catch {}
  return errText;
}

export async function apiGet(path: string) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, { cache: "no-store" });
  if (!res.ok) {
    const errorMsg = await extractErrorMessage(res);
    throw new Error(errorMsg);
  }
  return res.json();
}

export async function apiPost(path: string, body?: unknown) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errorMsg = await extractErrorMessage(res);
    throw new Error(errorMsg);
  }
  return res.json();
}

export async function apiDelete(path: string) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, { method: "DELETE" });
  if (!res.ok) {
    const errorMsg = await extractErrorMessage(res);
    throw new Error(errorMsg);
  }
  return res.json();
}

export async function apiPatch(path: string, body?: unknown) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errorMsg = await extractErrorMessage(res);
    throw new Error(errorMsg);
  }
  return res.json();
}

/**
 * Converte URLs relativas (/uploads/logos/...) para URLs absolutas no host correto da API
 */
export function resolveImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string" || !url.trim()) return null;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  const baseUrl = getApiUrl();
  const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${baseUrl}${cleanPath}`;
}

/**
 * Upload de logótipo/imagem com conversão para Base64
 */
export async function uploadLogo(file: File): Promise<{ url: string; filename: string; size_bytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = reader.result as string;
        const res = await apiPost("/admin/upload/logo", {
          data: base64Data,
          filename: file.name,
        });
        resolve(res);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error("Erro ao ler ficheiro de imagem"));
    reader.readAsDataURL(file);
  });
}

/**
 * Upload de modelo neural (.onnx ou .pt) com progresso em tempo real
 */
export async function uploadModelWithProgress(
  serverId: string,
  version: string,
  file: File,
  onProgress?: (progress: number, loaded: number, total: number) => void
): Promise<any> {
  return new Promise(async (resolve, reject) => {
    try {
      const buffer = await file.arrayBuffer();
      const baseUrl = getApiUrl();
      const url = `${baseUrl}/admin/servidores/${encodeURIComponent(serverId)}/modelos/upload?version=${encodeURIComponent(version.trim())}`;

      const xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");

      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress(percent, event.loaded, event.total);
          }
        };
      }

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            resolve(data);
          } catch {
            resolve({ ok: true });
          }
        } else {
          let errorMsg = `Erro HTTP ${xhr.status}`;
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (parsed.error) errorMsg = parsed.error;
          } catch {
            if (xhr.responseText) errorMsg = xhr.responseText;
          }
          reject(new Error(errorMsg));
        }
      };

      xhr.onerror = () => {
        reject(new Error("Falha na ligação de rede ao enviar modelo"));
      };

      xhr.send(buffer);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Descarrega o modelo neural desencriptado (.onnx ou .pt) diretamente para o computador
 */
export async function downloadModel(
  serverId: string,
  modelId: string,
  fallbackFilename: string = "modelo"
): Promise<void> {
  const baseUrl = getApiUrl();
  const url = `${baseUrl}/admin/servidores/${encodeURIComponent(serverId)}/modelos/${encodeURIComponent(modelId)}/download`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/octet-stream",
    },
  });

  if (!res.ok) {
    let errMsg = `Erro ao descarregar modelo (${res.status})`;
    try {
      const json = await res.json();
      if (json.error) errMsg = json.error;
    } catch {}
    throw new Error(errMsg);
  }

  let filename = fallbackFilename;
  const disposition = res.headers.get("Content-Disposition");
  if (disposition && disposition.includes("filename=")) {
    const match = disposition.match(/filename=["']?([^"';]+)["']?/);
    if (match && match[1]) {
      filename = match[1];
    }
  }

  const blob = await res.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(blobUrl);
}
