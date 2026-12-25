import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDebouncedValue } from "@mantine/hooks";
import { getTimeline, sessaoKeys, type TimelinePage } from "../../api";
import { Button } from "../../components/ui/button";
import { SessionEventsTimeline } from "./SessionEventsTimeline";

export function useTimeline(id: string, active: boolean | undefined) {
  const [category, choose] = useState("all");
  const [search, searchFor] = useState("");
  const [q] = useDebouncedValue(search, 250);
  const [history, setHistory] = useState<string[]>([]);
  const before = history.at(-1) ?? "";
  const client = useQueryClient();
  const queryKey = sessaoKeys.events(id, { category, q, before });
  const query = useQuery({
    queryKey,
    enabled: !!id,
    retry: false,
    gcTime: 60000,
    refetchInterval: active && !before ? 5000 : false,
    queryFn: async ({ signal }) => {
      const args = { category, q };
      const previous = client.getQueryData<TimelinePage>(queryKey);
      const after = previous?.events[0]?.cursor;
      if (before || !after || !previous || !active)
        return getTimeline(id, before ? { ...args, before } : args, signal);
      const next = await getTimeline(id, { ...args, after }, signal);
      // After a prolonged outage, recover the newest window. Older rows remain reachable by cursor.
      if (next.has_more) return getTimeline(id, args, signal);
      const merged = [
        ...new Map(
          [...next.events, ...previous.events].map((event) => [
            event.id,
            event,
          ]),
        ).values(),
      ];
      return {
        events: merged.slice(0, 50),
        has_more: previous.has_more || merged.length > 50,
      };
    },
  });
  const { refetch } = query;
  const wasActive = useRef(active);
  useEffect(() => {
    if (active === false && wasActive.current && !before) void refetch();
    wasActive.current = active;
  }, [active, before, refetch]);
  const events = query.data?.events ?? [];
  const oldest = events.at(-1)?.cursor;
  return {
    query,
    events,
    render: (start: string) => (
      <>
        <div className="vv-filters">
          {["Todos", "Ações", "Alvos", "Erros"].map((label, i) => {
            const value = ["all", "actions", "targets", "errors"][i];
            return (
              <Button
                key={value}
                size="sm"
                variant={category === value ? "default" : "outline"}
                aria-pressed={category === value}
                onClick={() => {
                  choose(value);
                  setHistory([]);
                }}
              >
                {label}
              </Button>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            disabled={!query.data?.has_more || !oldest}
            onClick={() => oldest && setHistory([...history, oldest])}
          >
            Anteriores
          </Button>
          {before && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setHistory(history.slice(0, -1))}
            >
              Mais recentes
            </Button>
          )}
          <input
            aria-label="Pesquisar em todos os eventos"
            maxLength={160}
            placeholder="Pesquisar no histórico…"
            value={search}
            onChange={(e) => {
              searchFor(e.target.value);
              setHistory([]);
            }}
          />
        </div>
        {query.isError && (
          <div role="alert">
            Histórico indisponível.{" "}
            {query.dataUpdatedAt > 0 &&
              "Última atualização às " +
                new Date(query.dataUpdatedAt).toLocaleTimeString("pt-PT")}{" "}
            <Button variant="outline" onClick={() => refetch()}>
              Tentar novamente
            </Button>
          </div>
        )}
        {(query.data || query.isLoading) && (
          <SessionEventsTimeline
            key={JSON.stringify([q, category, before])}
            remote
            events={events}
            sessionStartTime={start}
            loading={query.isLoading}
          />
        )}
      </>
    ),
  };
}
