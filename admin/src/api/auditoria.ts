import { z } from "zod";
import { api } from "./client";

export const auditoriaKeys = {
  all: ["auditoria"] as const,
  lists: () => [...auditoriaKeys.all, "list"] as const,
  list: (params?: Record<string, unknown>) =>
    [...auditoriaKeys.lists(), params] as const,
};

export const LogAuditoriaSchema = z
  .object({
    id: z.string(),
    acao: z.string(),
    detalhes: z.string().nullable().optional(),
    criado_em: z.string(),
    id_utilizador_afetado: z.string().nullable().optional(),
    id_administrador: z.string().nullable().optional(),
  })
  .passthrough();
export type LogAuditoria = z.infer<typeof LogAuditoriaSchema>;

export const ListAuditoriaResponseSchema = z.object({
  rows: z.array(LogAuditoriaSchema),
  total: z.number(),
});
export type ListAuditoriaResponse = z.infer<typeof ListAuditoriaResponseSchema>;

export async function listAuditoria(params?: {
  limit?: number;
  offset?: number;
}): Promise<ListAuditoriaResponse> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));

  const qs = query.toString();
  const path = qs ? `/admin/auditoria?${qs}` : "/admin/auditoria";
  const raw = await api<{ rows: unknown[]; total: number }>(path);

  return {
    rows: z.array(LogAuditoriaSchema).parse(raw.rows || []),
    total: typeof raw.total === "number" ? raw.total : (raw.rows || []).length,
  };
}

export const listAuditoriaLogs = listAuditoria;
