import { useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Collapse,
  Code,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
  Timeline,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBroom,
  faCheck,
  faChevronDown,
  faChevronUp,
  faCode,
  faCompass,
  faCrosshairs,
  faPlay,
  faSearch,
  faStop,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import type { SessionEvent } from "../../api";

export type EventCategory =
  "init" | "target" | "actions" | "sweep" | "goal" | "error" | "stop" | "other";

export function getEventCategory(tipo: string): EventCategory {
  const t = tipo.toUpperCase();
  if (t === "BOT_START" || t === "INIT") return "init";
  if (t === "TARGET_LOCKED" || t.includes("TARGET")) return "target";
  if (t === "ACTIONS_UPDATE" || t.includes("ACTION") || t.includes("COCO"))
    return "actions";
  if (t === "TIMEOUT" || t === "BOT_UNSTICK") return "error";
  if (t.startsWith("SWEEP") || t.includes("SWEEP")) return "sweep";
  if (t === "GOAL_REACHED" || t.includes("GOAL")) return "goal";
  if (
    t === "CRASH" ||
    t === "FATAL_ERROR" ||
    t === "ERROR" ||
    t.includes("ERROR") ||
    t.includes("CRASH") ||
    t.includes("FATAL")
  )
    return "error";
  if (t === "BOT_STOP" || t === "ADMIN_STOP" || t.includes("STOP"))
    return "stop";
  return "other";
}

export interface EventConfig {
  category: EventCategory;
  label: string;
  color: string;
  icon: typeof faPlay;
}

export function getEventConfig(tipo: string): EventConfig {
  const category = getEventCategory(tipo);
  switch (category) {
    case "init":
      return {
        category,
        label: "Inicialização do Bot",
        color: "green",
        icon: faPlay,
      };
    case "target":
      return {
        category,
        label: "Alvo Detetado",
        color: "cyan",
        icon: faCrosshairs,
      };
    case "actions":
      return {
        category,
        label: "Atualização de Ações / Cócós",
        color: "teal",
        icon: faBroom,
      };
    case "sweep":
      return {
        category,
        label:
          tipo.toUpperCase() === "SWEEP_START"
            ? "Início de Varredura"
            : "Passo de Varredura",
        color: "blue",
        icon: faCompass,
      };
    case "goal":
      return {
        category,
        label: "Meta Concluída",
        color: "yellow",
        icon: faCheck,
      };
    case "error":
      return {
        category,
        label: "Erro / Falha Crítica",
        color: "red",
        icon: faTriangleExclamation,
      };
    case "stop":
      return {
        category,
        label:
          tipo.toUpperCase() === "ADMIN_STOP"
            ? "Paragem Administrativa"
            : "Paragem do Bot",
        color: "orange",
        icon: faStop,
      };
    default:
      return {
        category,
        label: tipo,
        color: "gray",
        icon: faCompass,
      };
  }
}

export function formatRelativeTimestamp(
  eventTs: string,
  startTs?: string | null,
): { relative: string; absolute: string } {
  const d = new Date(eventTs);
  const isValid = !isNaN(d.getTime());
  const absolute = isValid ? d.toLocaleTimeString("pt-PT") : eventTs;

  if (!startTs) {
    return { relative: "+00:00", absolute };
  }

  const startDate = new Date(startTs);
  if (isNaN(startDate.getTime()) || !isValid) {
    return { relative: "+00:00", absolute };
  }

  const diffMs = d.getTime() - startDate.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  const relative = `+${m}m ${String(s).padStart(2, "0")}s`;

  return { relative, absolute };
}

export function parseEventMeta(meta: unknown): Record<string, unknown> | null {
  if (!meta) return null;
  if (typeof meta === "string") {
    try {
      return JSON.parse(meta);
    } catch {
      return { raw: meta };
    }
  }
  if (typeof meta === "object") {
    return meta as Record<string, unknown>;
  }
  return { value: meta };
}

export type EventFilterType = "all" | "actions" | "targets" | "errors";

export interface SessionEventsTimelineProps {
  remote?: boolean;
  events: SessionEvent[];
  sessionStartTime?: string | null;
  loading?: boolean;
}

export function SessionEventsTimeline({
  remote,
  events,
  sessionStartTime,
  loading = false,
}: SessionEventsTimelineProps) {
  const [page, setPage] = useState(0);
  const [filter, selectFilter] = useState<EventFilterType>("all");
  function setFilter(value: EventFilterType) {
    setPage(0);
    selectFilter(value);
  }
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Category counts for pills
  const counts = useMemo(() => {
    let actionsCount = 0;
    let targetsCount = 0;
    let errorsCount = 0;

    events.forEach((ev) => {
      const cat = getEventCategory(ev.tipo);
      if (cat === "actions" || cat === "goal") actionsCount++;
      if (cat === "target" || cat === "sweep") targetsCount++;
      if (cat === "error") errorsCount++;
    });

    return {
      all: events.length,
      actions: actionsCount,
      targets: targetsCount,
      errors: errorsCount,
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      const cat = getEventCategory(ev.tipo);

      if (filter === "actions") {
        if (cat !== "actions" && cat !== "goal") return false;
      } else if (filter === "targets") {
        if (cat !== "target" && cat !== "sweep") return false;
      } else if (filter === "errors") {
        if (cat !== "error") return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesTipo = ev.tipo.toLowerCase().includes(q);
        const matchesMeta = ev.meta
          ? JSON.stringify(ev.meta).toLowerCase().includes(q)
          : false;
        return matchesTipo || matchesMeta;
      }

      return true;
    });
  }, [events, filter, search]);

  // Keep filters global, render only a bounded slice of the newest matches.
  const pageSize = 100;
  const pages = Math.ceil(filteredEvents.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  const end = filteredEvents.length - current * pageSize;
  const visible = filteredEvents.slice(Math.max(0, end - pageSize), end);
  const phases = visible.map((event) => getEventCategory(event.tipo));

  return (
    <Paper
      withBorder
      p="md"
      radius="sm"
      data-testid="session-events-timeline-card"
    >
      <Stack gap="md">
        {!remote && (
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Group gap="xs" wrap="wrap" data-testid="timeline-filter-pills">
              <Button
                size="xs"
                radius="xl"
                variant={filter === "all" ? "filled" : "outline"}
                color={filter === "all" ? "brand" : "secondary"}
                onClick={() => setFilter("all")}
                data-testid="filter-pill-all"
              >
                Todos
                <Badge
                  size="xs"
                  variant="light"
                  color={filter === "all" ? "brand" : "secondary"}
                  ml={6}
                >
                  {counts.all}
                </Badge>
              </Button>

              <Button
                size="xs"
                radius="xl"
                variant={filter === "actions" ? "filled" : "outline"}
                color={filter === "actions" ? "teal" : "secondary"}
                onClick={() => setFilter("actions")}
                data-testid="filter-pill-actions"
              >
                Ações & Cócós
                <Badge
                  size="xs"
                  variant="light"
                  color={filter === "actions" ? "teal" : "secondary"}
                  ml={6}
                >
                  {counts.actions}
                </Badge>
              </Button>

              <Button
                size="xs"
                radius="xl"
                variant={filter === "targets" ? "filled" : "outline"}
                color={filter === "targets" ? "cyan" : "secondary"}
                onClick={() => setFilter("targets")}
                data-testid="filter-pill-targets"
              >
                Alvos
                <Badge
                  size="xs"
                  variant="light"
                  color={filter === "targets" ? "cyan" : "secondary"}
                  ml={6}
                >
                  {counts.targets}
                </Badge>
              </Button>

              <Button
                size="xs"
                radius="xl"
                variant={filter === "errors" ? "filled" : "outline"}
                color={filter === "errors" ? "danger" : "secondary"}
                onClick={() => setFilter("errors")}
                data-testid="filter-pill-errors"
              >
                Erros
                <Badge
                  size="xs"
                  variant="light"
                  color={filter === "errors" ? "danger" : "secondary"}
                  ml={6}
                >
                  {counts.errors}
                </Badge>
              </Button>
            </Group>

            <TextInput
              placeholder="Filtrar eventos..."
              size="xs"
              leftSection={<FontAwesomeIcon icon={faSearch} />}
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.currentTarget.value);
              }}
              style={{ maxWidth: 260 }}
              data-testid="input-search-events"
            />
          </Group>
        )}

        {pages > 1 && (
          <Group justify="space-between">
            <Button
              size="xs"
              variant="subtle"
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            >
              Anteriores
            </Button>
            <Text size="xs">
              {end - visible.length + 1}–{end} de {filteredEvents.length}
            </Text>
            <Button
              size="xs"
              variant="subtle"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              Recentes
            </Button>
          </Group>
        )}
        {/* Timeline Content */}
        {loading ? (
          <Text size="sm" c="dimmed" p="md" ta="center">
            A carregar eventos da sessão…
          </Text>
        ) : filteredEvents.length === 0 ? (
          <Box p="xl" ta="center">
            <Text size="sm" c="dimmed">
              {events.length === 0
                ? "Nenhum evento registado nesta sessão."
                : "Nenhum evento corresponde ao filtro selecionado."}
            </Text>
          </Box>
        ) : (
          <Timeline
            active={visible.length}
            bulletSize={28}
            lineWidth={2}
            data-testid="mantine-timeline"
          >
            {visible.map((event, index) => {
              const config = getEventConfig(event.tipo);
              const { relative, absolute } = formatRelativeTimestamp(
                event.ts,
                sessionStartTime,
              );
              const metaObj = parseEventMeta(event.meta);
              const hasMeta = metaObj && Object.keys(metaObj).length > 0;
              const isExpanded = Boolean(expandedIds[event.id]);

              // Meta highlight details
              const recolhidas =
                metaObj?.recolhidas ??
                metaObj?.recolhidos ??
                metaObj?.acoes_recolhidas ??
                metaObj?.collected;
              const restantes =
                metaObj?.restantes ??
                metaObj?.acoes_restantes ??
                metaObj?.remaining;
              const confidence = metaObj?.confidence;
              const errorMessage =
                metaObj?.error ?? metaObj?.message ?? metaObj?.friendly_error;
              const exitCode = metaObj?.exit_code;

              return (
                <Timeline.Item
                  key={event.id}
                  bullet={
                    <FontAwesomeIcon
                      icon={config.icon}
                      style={{ fontSize: "12px" }}
                    />
                  }
                  color={config.color}
                  title={
                    <Group justify="space-between" align="center" wrap="wrap">
                      <Group gap="xs" align="center">
                        {phases[index] !== phases[index - 1] && (
                          <Text fw={600} size="sm">
                            {config.label}
                          </Text>
                        )}
                        <Badge
                          size="xs"
                          variant="light"
                          color={config.color}
                          data-testid={`badge-event-type-${event.id}`}
                        >
                          {event.tipo}
                        </Badge>
                      </Group>

                      <Group gap={6} align="center">
                        <Badge
                          variant="outline"
                          color="secondary"
                          size="xs"
                          ff="monospace"
                          data-testid={`badge-relative-time-${event.id}`}
                        >
                          {typeof metaObj?.elapsed_ms === "number"
                            ? "+" +
                              (metaObj.elapsed_ms / 1000).toFixed(2) +
                              " s"
                            : relative}
                        </Badge>
                        <Text size="xs" c="dimmed" ff="monospace">
                          {event.source && event.source + " "}
                          {absolute}
                          {event.client_seq != null && " #" + event.client_seq}
                          {event.received_at &&
                            " · recebido às " +
                              new Date(event.received_at).toLocaleTimeString(
                                "pt-PT",
                              )}
                        </Text>
                      </Group>
                    </Group>
                  }
                  data-testid={`timeline-item-${event.id}`}
                >
                  <Stack gap="xs" mt={4}>
                    {/* Specific Highlights for Event Types */}
                    {config.category === "actions" && (
                      <Group gap="xs" wrap="wrap">
                        {recolhidas !== undefined && (
                          <Badge
                            color="teal"
                            variant="filled"
                            size="sm"
                            data-testid={`badge-recolhidas-${event.id}`}
                          >
                            {String(recolhidas)} recolhida(s)
                          </Badge>
                        )}
                        {restantes !== undefined && (
                          <Badge
                            color="secondary"
                            variant="light"
                            size="sm"
                            data-testid={`badge-restantes-${event.id}`}
                          >
                            {String(restantes)} restante(s)
                          </Badge>
                        )}
                      </Group>
                    )}

                    {config.category === "target" &&
                      confidence !== undefined && (
                        <Group gap="xs" wrap="wrap">
                          <Badge
                            color="cyan"
                            variant="filled"
                            size="sm"
                            data-testid={`badge-confidence-${event.id}`}
                          >
                            Confiança:{" "}
                            {typeof confidence === "number"
                              ? `${Math.round(confidence <= 1 ? confidence * 100 : confidence)}%`
                              : String(confidence)}
                          </Badge>
                          {Boolean(metaObj?.target_hwnd) && (
                            <Badge
                              color="secondary"
                              variant="outline"
                              size="sm"
                            >
                              HWND: {String(metaObj?.target_hwnd)}
                            </Badge>
                          )}
                        </Group>
                      )}

                    {config.category === "error" && (
                      <Group gap="xs" wrap="wrap">
                        {Boolean(errorMessage) && (
                          <Badge
                            color="danger"
                            variant="filled"
                            size="sm"
                            data-testid={`badge-error-msg-${event.id}`}
                          >
                            {String(errorMessage)}
                          </Badge>
                        )}
                        {exitCode !== undefined && (
                          <Badge
                            color="danger"
                            variant="outline"
                            size="sm"
                            data-testid={`badge-exit-code-${event.id}`}
                          >
                            Exit Code: {String(exitCode)}
                          </Badge>
                        )}
                      </Group>
                    )}

                    {/* Expandable Metadata View */}
                    {hasMeta && (
                      <Box mt={2}>
                        <Button
                          variant="subtle"
                          size="compact-xs"
                          color="secondary"
                          leftSection={
                            <FontAwesomeIcon
                              icon={isExpanded ? faChevronUp : faChevronDown}
                            />
                          }
                          rightSection={<FontAwesomeIcon icon={faCode} />}
                          onClick={() => toggleExpand(event.id)}
                          data-testid={`btn-toggle-meta-${event.id}`}
                        >
                          {isExpanded ? "Ocultar JSON" : "Ver Metadados"}
                        </Button>

                        <Collapse expanded={isExpanded}>
                          <Code
                            block
                            mt="xs"
                            p="xs"
                            data-testid={`code-meta-${event.id}`}
                            style={{
                              maxHeight: "220px",
                              overflow: "auto",
                              fontSize: "11px",
                              backgroundColor: "#f8faff",
                              border:
                                "1px solid var(--mantine-color-default-border)",
                              borderRadius: "var(--mantine-radius-sm)",
                            }}
                          >
                            {isExpanded && JSON.stringify(metaObj, null, 2)}
                          </Code>
                        </Collapse>
                      </Box>
                    )}
                  </Stack>
                </Timeline.Item>
              );
            })}
          </Timeline>
        )}
      </Stack>
    </Paper>
  );
}
