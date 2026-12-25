import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { z } from "zod";
const schema = z.object({
  bytes: z.number(),
  events: z.number(),
  waitMs: z.number(),
  sqlMs: z.number(),
  connections: z.number(),
  waiting: z.number(),
  rss: z.number(),
  maintenance: z.object({
    enabled: z.boolean(),
    lastRun: z.string().nullable(),
    deleted: z.number(),
    suspended: z.boolean(),
  }),
});
const mib = (n: number) =>
  (n / 1048576).toLocaleString("pt-PT", { maximumFractionDigits: 1 }) + " MiB";
export function SystemStatus() {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["system"],
    queryFn: async () => schema.parse(await api("/admin/system")),
    retry: false,
    staleTime: 15000,
  });
  const m = data?.maintenance;
  return (
    <section className="vv-system">
      <header>
        <h2>Sistema e histórico</h2>
        <Button
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => refetch()}
        >
          Atualizar diagnóstico
        </Button>
      </header>
      {isError && <p role="alert">Não foi possível atualizar o diagnóstico.</p>}
      {data && m && (
        <>
          <dl>
            {Object.entries({
              "Base de dados": mib(data.bytes),
              "Eventos e índices": mib(data.events),
              "Memória da API": mib(data.rss),
              "Ligações ao PostgreSQL":
                data.connections + " · " + data.waiting + " em espera",
              "Espera por ligação": data.waitMs + " ms",
              "Consulta de diagnóstico": data.sqlMs + " ms",
            }).map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <Badge variant={m.suspended ? "destructive" : "secondary"}>
            {m.suspended
              ? "Limpeza suspensa"
              : m.enabled
                ? "Limpeza automática ativa"
                : "Limpeza desativada"}
          </Badge>
          <p>
            Retenção de detalhes durante 30 dias após o fim da sessão. As
            estatísticas são preservadas.
          </p>
          {m.lastRun && (
            <small>
              Última manutenção em {new Date(m.lastRun).toLocaleString("pt-PT")}{" "}
              · {m.deleted} eventos removidos desde o arranque
            </small>
          )}
        </>
      )}
    </section>
  );
}
