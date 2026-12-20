import { z } from "zod";
import { api, getApiUrl } from "./client";
import { panelToken, endSession } from "./panelSession";

export const servidorKeys = {
  all: ["servidores"] as const,
  lists: () => [...servidorKeys.all, "list"] as const,
  list: () => [...servidorKeys.lists()] as const,
  details: () => [...servidorKeys.all, "detail"] as const,
  detail: (id: string) => [...servidorKeys.details(), id] as const,
};

export const ModeloSchema = z
  .object({
    id: z.string(),
    version: z.string(),
    filename: z.string(),
    size_bytes: z.number(),
    sha256: z.string().optional(),
    is_latest: z.boolean(),
    criado_em: z.string(),
  })
  .passthrough();
export type Modelo = z.infer<typeof ModeloSchema>;

export const OcrCropConfigSchema = z
  .object({
    top: z.number().optional(),
    bottom: z.number().optional(),
    left: z.number().optional(),
    right: z.number().optional(),
  })
  .passthrough();
export type OcrCropConfig = z.infer<typeof OcrCropConfigSchema>;

export const OcrPreConfigSchema = z
  .object({
    upscale: z.number().optional(),
    threshold: z.number().optional(),
    use_threshold: z.boolean().optional(),
    invert: z.boolean().optional(),
    blur: z.number().optional(),
  })
  .passthrough();
export type OcrPreConfig = z.infer<typeof OcrPreConfigSchema>;

export const OcrConfigSchema = z
  .object({
    crop: OcrCropConfigSchema.optional(),
    preprocessing: OcrPreConfigSchema.optional(),
  })
  .passthrough();
export type OcrConfig = z.infer<typeof OcrConfigSchema>;

export const ServidorSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    logo_url: z.string().nullable().optional(),
    ativo: z.boolean(),
    criado_em: z.string().optional(),
    modelos: z.array(ModeloSchema).nullable().optional(),
    ocr_config: OcrConfigSchema.nullable().optional(),
  })
  .passthrough();
export type Servidor = z.infer<typeof ServidorSchema>;

export interface CreateServidorData {
  id: string;
  name: string;
  logo_url?: string | null;
  ativo?: boolean;
  ocr_config?: OcrConfig | null;
}

export interface UpdateServidorData {
  name?: string;
  logo_url?: string | null;
  ativo?: boolean;
  ocr_config?: OcrConfig | null;
}

export async function listServidores(): Promise<Servidor[]> {
  const raw = await api<unknown[]>("/admin/servidores");
  return z.array(ServidorSchema).parse(raw || []);
}

export async function createServidor(
  data: CreateServidorData,
): Promise<Servidor> {
  const raw = await api<unknown>("/admin/servidores", "POST", data);
  return ServidorSchema.parse(raw);
}

export async function updateServidor(
  id: string,
  data: UpdateServidorData,
): Promise<Servidor> {
  const raw = await api<unknown>(
    `/admin/servidores/${encodeURIComponent(id)}`,
    "PATCH",
    data,
  );
  return ServidorSchema.parse(raw);
}

export async function deleteServidor(
  id: string,
  permanente: boolean = false,
): Promise<{ ok: boolean; permanent?: boolean }> {
  const qs = permanente ? "?permanente=true" : "";
  return api(`/admin/servidores/${encodeURIComponent(id)}${qs}`, "DELETE");
}

export async function uploadLogo(
  file: File,
): Promise<{ url: string; filename: string; size_bytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = reader.result as string;
        const res = await api<{
          url: string;
          filename: string;
          size_bytes: number;
        }>("/admin/upload/logo", "POST", {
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

export async function uploadModelWithProgress(
  serverId: string,
  version: string,
  file: File,
  onProgress?: (percent: number, loaded: number, total: number) => void,
): Promise<{ ok: boolean; id?: string; version?: string }> {
  return new Promise(async (resolve, reject) => {
    try {
      const buffer = await file.arrayBuffer();
      const baseUrl = getApiUrl();
      const url = `${baseUrl}/admin/servidores/${encodeURIComponent(serverId)}/modelos/upload?version=${encodeURIComponent(version.trim())}`;

      const xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      const token = panelToken(baseUrl);
      if (token) xhr.setRequestHeader("Authorization", "Bearer " + token);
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
        if (xhr.status === 401) endSession(token);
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

export async function downloadModel(
  serverId: string,
  modelId: string,
  fallbackFilename: string = "modelo",
): Promise<void> {
  const baseUrl = getApiUrl();
  const url = `${baseUrl}/admin/servidores/${encodeURIComponent(serverId)}/modelos/${encodeURIComponent(modelId)}/download`;

  const token = panelToken(baseUrl);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Accept: "application/octet-stream",
    },
  });

  if (!res.ok) {
    if (res.status === 401) endSession(token);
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
  if (typeof window !== "undefined") {
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
  }
}

export async function deleteModel(
  serverId: string,
  modelId: string,
): Promise<{ ok: boolean; id: string }> {
  return api(
    `/admin/servidores/${encodeURIComponent(serverId)}/modelos/${encodeURIComponent(modelId)}`,
    "DELETE",
  );
}
