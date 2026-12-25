import { Link } from "react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Group,
  Menu,
  Modal,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faClock,
  faFileCsv,
  faSearch,
  faServer,
  faTableColumns,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  clearSessoesConcluidas,
  listSessoes,
  sessaoKeys,
  type Sessao,
  type SessionConfig,
} from "../../api";
import { DataTable, type Column } from "../../components/DataTable";
import { PageControl } from "../../components/PageControl";
import { exportTableToCSV, type CsvColumn } from "../../utils/exportCsv";
import { SessaoActions } from "./SessaoActions";

export function formatSessionDuration(seconds?: number | null): string {
  if (
    seconds === undefined ||
    seconds === null ||
    isNaN(seconds) ||
    seconds < 0
  ) {
    return "—";
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export function formatGoalText(config?: SessionConfig | null): string {
  if (!config || !config.goalType) return "Padrão";
  switch (config.goalType) {
    case "complete":
      return "Concluir tudo";
    case "stop_at_one":
      return "Parar no 1";
    case "count":
      return `Meta: ${config.goalValue ?? 0}`;
    case "remaining":
      return `Restar: ${config.goalValue ?? 0}`;
    case "time":
      return `Hora: ${config.goalTime || "--:--"}`;
    case "none":
      return "Sem meta";
    default:
      return config.goalType;
  }
}

export function formatActionText(action?: string): string {
  switch (action) {
    case "f8_quit":
      return "F8 Quit";
    case "shutdown_pc":
      return "Desligar PC";
    case "lock_windows":
      return "Bloquear Windows";
    case "stop_agent":
      return "Parar Agente";
    default:
      return action || "F8 Quit";
  }
}

export function getSessionStatusBadge(sessao: Sessao) {
  if (
    sessao.tem_erro ||
    sessao.estado === "erro" ||
    sessao.estado === "falhada"
  ) {
    return (
      <Badge
        color="danger"
        variant="light"
        size="sm"
        data-testid={`badge-status-${sessao.id}`}
      >
        Falhada
      </Badge>
    );
  }
  if (sessao.estado === "ativa") {
    return (
      <Badge
        color="brand"
        variant="light"
        size="sm"
        data-testid={`badge-status-${sessao.id}`}
      >
        Em Execução
      </Badge>
    );
  }
  return (
    <Badge
      color="secondary"
      variant="light"
      size="sm"
      data-testid={`badge-status-${sessao.id}`}
    >
      Concluída
    </Badge>
  );
}

export type ColumnKey =
  | "nome_utilizador"
  | "servidor"
  | "inicio_em"
  | "duracao"
  | "hwid"
  | "configuracao"
  | "acoes_recolhidas"
  | "estado"
  | "acoes";

export interface ColumnDefinition {
  id: ColumnKey;
  label: string;
  defaultVisible: boolean;
}

export const ALL_COLUMNS: ColumnDefinition[] = [
  { id: "nome_utilizador", label: "Utilizador", defaultVisible: true },
  { id: "servidor", label: "Servidor", defaultVisible: true },
  { id: "inicio_em", label: "Início", defaultVisible: true },
  { id: "duracao", label: "Duração", defaultVisible: true },
  { id: "hwid", label: "HWID / Janela", defaultVisible: false },
  { id: "configuracao", label: "Meta & Ação", defaultVisible: false },
  { id: "acoes_recolhidas", label: "Cócós / Ações", defaultVisible: true },
  { id: "estado", label: "Estado", defaultVisible: true },
  { id: "acoes", label: "Ações", defaultVisible: true },
];

export interface SessoesTableProps {
  initialAtivasOnly?: boolean;
}

export function SessoesTable({ initialAtivasOnly = false }: SessoesTableProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 300);
  const [ativasOnly, setAtivasOnly] = useState(initialAtivasOnly);
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = 15;
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const [visibleColumns, setVisibleColumns] = useState<
    Record<ColumnKey, boolean>
  >(() => {
    const initial: Partial<Record<ColumnKey, boolean>> = {};
    ALL_COLUMNS.forEach((col) => {
      initial[col.id] = col.defaultVisible;
    });
    return initial as Record<ColumnKey, boolean>;
  });

  // Reset page index on search or filter change
  useEffect(() => {
    setPageIndex(0);
  }, [debouncedSearch, ativasOnly]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: sessaoKeys.list({
      limit: pageSize,
      offset: pageIndex * pageSize,
      ativas_only: ativasOnly,
      q: debouncedSearch.trim() || undefined,
    }),
    queryFn: () =>
      listSessoes({
        limit: pageSize,
        offset: pageIndex * pageSize,
        ativas_only: ativasOnly,
        q: debouncedSearch.trim() || undefined,
      }),
    refetchInterval: (query) => {
      if (ativasOnly) return 15000;
      const rows = (query.state.data as { rows?: Sessao[] } | undefined)?.rows;
      if (rows && rows.some((s) => s.estado === "ativa")) {
        return 15000;
      }
      return false;
    },
  });

  const clearMutation = useMutation({
    mutationFn: async () => {
      return clearSessoesConcluidas();
    },
    onSuccess: (res) => {
      notifications.show({
        title: "Sessões Limpas",
        message: `${res.deleted ?? 0} sessão(ões) concluída(s) eliminada(s).`,
        color: "success",
      });
      setClearModalOpen(false);
      queryClient.invalidateQueries({ queryKey: sessaoKeys.all });
    },
    onError: (err: any) => {
      notifications.show({
        title: "Erro ao limpar sessões",
        message: err?.message || "Falha ao limpar sessões concluídas.",
        color: "danger",
      });
    },
  });

  const sessions = data?.rows ?? [];
  const totalCount = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  const handleExportCsv = () => {
    const activeCols = ALL_COLUMNS.filter(
      (col) => visibleColumns[col.id] && col.id !== "acoes",
    );

    const csvColumns: CsvColumn<Sessao>[] = activeCols.map((col) => {
      switch (col.id) {
        case "nome_utilizador":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) =>
              item.nome_utilizador
                ? `${item.nome_utilizador}${item.utilizador_id ? ` (${item.utilizador_id})` : ""}`
                : item.utilizador_id || "Anónimo",
          };
        case "servidor":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) => item.servidor || "Padrão",
          };
        case "inicio_em":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) => item.inicio_em,
          };
        case "duracao":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) => formatSessionDuration(item.duracao_segundos),
          };
        case "hwid":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) =>
              `${item.hwid || "N/A"}${item.janela_processo ? ` [${item.janela_processo}]` : ""}`,
          };
        case "configuracao":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) =>
              `${formatGoalText(item.configuracao)} / ${formatActionText(item.configuracao?.goalAction)}`,
          };
        case "acoes_recolhidas":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) => item.acoes_recolhidas ?? 0,
          };
        case "estado":
          return {
            id: col.id,
            header: col.label,
            getValue: (item) =>
              item.tem_erro || item.estado === "erro"
                ? "Falhada"
                : item.estado === "ativa"
                  ? "Em Execução"
                  : "Concluída",
          };
        default:
          return {
            id: col.id,
            header: col.label,
            getValue: (item: any) => item[col.id],
          };
      }
    });

    const timestamp = new Date().toISOString().slice(0, 10);
    exportTableToCSV(sessions, csvColumns, `sessoes_${timestamp}.csv`);
    notifications.show({
      title: "CSV Exportado",
      message: `${sessions.length} linha(s) exportada(s) para CSV com sucesso.`,
      color: "success",
    });
  };

  const allDefinedColumns: Column<Sessao>[] = useMemo(
    () => [
      {
        id: "nome_utilizador",
        header: "Utilizador",
        render: (item) => {
          const initials = (item.nome_utilizador || "U")
            .slice(0, 2)
            .toUpperCase();
          return (
            <Group gap="xs" wrap="nowrap">
              <Avatar color="brand" radius="sm" size="sm">
                {initials}
              </Avatar>
              <div style={{ minWidth: 0 }}>
                <Text
                  size="sm"
                  fw={600}
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  <Link className="vv-name" to={"/sessoes/" + item.id}>
                    {item.nome_utilizador || "Anónimo"}
                  </Link>
                </Text>
                {item.utilizador_id && (
                  <Text size="xs" c="dimmed" ff="monospace">
                    {item.utilizador_id}
                  </Text>
                )}
              </div>
            </Group>
          );
        },
      },
      {
        id: "servidor",
        header: "Servidor",
        render: (item) => (
          <Group gap={6} wrap="nowrap">
            <FontAwesomeIcon
              icon={faServer}
              style={{ color: "var(--mantine-color-dimmed)" }}
            />
            <Text size="sm" ff="monospace">
              {item.servidor || "Padrão"}
            </Text>
          </Group>
        ),
      },
      {
        id: "inicio_em",
        header: "Início",
        render: (item) => {
          const date = new Date(item.inicio_em);
          const isValid = !isNaN(date.getTime());
          return (
            <Stack gap={0}>
              <Text size="xs" fw={500}>
                {isValid ? date.toLocaleDateString("pt-PT") : item.inicio_em}
              </Text>
              <Text size="xs" c="dimmed" ff="monospace">
                {isValid ? date.toLocaleTimeString("pt-PT") : ""}
              </Text>
            </Stack>
          );
        },
      },
      {
        id: "duracao",
        header: "Duração",
        render: (item) => (
          <Group gap={6} wrap="nowrap">
            <FontAwesomeIcon
              icon={faClock}
              style={{ color: "var(--mantine-color-dimmed)" }}
            />
            <Text size="sm" ff="monospace">
              {formatSessionDuration(item.duracao_segundos)}
            </Text>
          </Group>
        ),
      },
      {
        id: "hwid",
        header: "HWID / Janela",
        render: (item) => (
          <Stack gap={0}>
            <Text size="xs" ff="monospace" title={item.hwid}>
              {item.hwid ? `${item.hwid.slice(0, 10)}…` : "N/A"}
            </Text>
            <Text size="xs" c="dimmed">
              {item.janela_processo && item.janela_processo !== "Desconhecida"
                ? item.janela_processo
                : "FiveM"}
            </Text>
          </Stack>
        ),
      },
      {
        id: "configuracao",
        header: "Meta & Ação",
        render: (item) => (
          <Stack gap={4}>
            <Group gap={4} wrap="wrap">
              <Badge variant="outline" color="secondary" size="xs">
                {formatGoalText(item.configuracao)}
              </Badge>
              <Badge variant="light" color="secondary" size="xs">
                {formatActionText(item.configuracao?.goalAction)}
              </Badge>
            </Group>
            {item.configuracao?.emergencyKey && (
              <Text size="xs" c="dimmed" ff="monospace">
                Emergência: {item.configuracao.emergencyKey}
              </Text>
            )}
          </Stack>
        ),
      },
      {
        id: "acoes_recolhidas",
        header: "Cócós / Ações",
        render: (item) => {
          const recolhidas = item.acoes_recolhidas;
          const restantes = item.acoes_restantes;
          const hasData = typeof recolhidas === "number" && recolhidas > 0;

          return (
            <Stack gap={2}>
              {hasData ? (
                <Badge
                  color="brand"
                  variant="filled"
                  size="sm"
                  radius="sm"
                  data-testid={`badge-cocos-${item.id}`}
                >
                  {recolhidas.toLocaleString("pt-PT")} recolhido(s)
                </Badge>
              ) : (
                <Text size="xs" c="dimmed">
                  —
                </Text>
              )}
              {typeof restantes === "number" && (
                <Text size="xs" c="dimmed">
                  {restantes} restante(s)
                </Text>
              )}
            </Stack>
          );
        },
      },
      {
        id: "estado",
        header: "Estado",
        render: (item) => getSessionStatusBadge(item),
      },
      {
        id: "acoes",
        header: "Ações",
        render: (item) => <SessaoActions sessao={item} />,
      },
    ],
    [],
  );

  const activeColumns = useMemo(() => {
    return allDefinedColumns.filter((col) => {
      const key = col.id as ColumnKey;
      return visibleColumns[key] ?? true;
    });
  }, [allDefinedColumns, visibleColumns]);

  return (
    <Paper withBorder p="md" radius="sm" data-testid="sessoes-table-card">
      <Stack gap="md">
        {/* Controls Toolbar */}
        <Group justify="space-between" align="center" wrap="wrap" gap="md">
          <Group
            gap="sm"
            style={{ flex: 1, minWidth: "260px", maxWidth: "480px" }}
          >
            <TextInput
              placeholder="Pesquisar por utilizador, servidor ou HWID..."
              leftSection={<FontAwesomeIcon icon={faSearch} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              size="xs"
              style={{ flex: 1 }}
              data-testid="input-search-sessoes"
            />
          </Group>

          <Group gap="xs" wrap="wrap">
            <SegmentedControl
              size="xs"
              value={ativasOnly ? "ativas" : "todas"}
              onChange={(val) => setAtivasOnly(val === "ativas")}
              data={[
                { label: "Todas as Sessões", value: "todas" },
                { label: "Apenas Ativas", value: "ativas" },
              ]}
              data-testid="filter-toggle"
            />

            <Menu
              shadow="md"
              width={200}
              position="bottom-end"
              closeOnItemClick={false}
            >
              <Menu.Target>
                <Button
                  variant="outline"
                  color="secondary"
                  size="xs"
                  leftSection={<FontAwesomeIcon icon={faTableColumns} />}
                  data-testid="btn-toggle-columns"
                >
                  Colunas
                </Button>
              </Menu.Target>
              <Menu.Dropdown data-testid="menu-columns-dropdown">
                <Menu.Label>Colunas Visíveis</Menu.Label>
                {ALL_COLUMNS.map((col) => (
                  <Menu.Item
                    key={col.id}
                    closeMenuOnClick={false}
                    onClick={() => {
                      setVisibleColumns((prev) => ({
                        ...prev,
                        [col.id]: !prev[col.id],
                      }));
                    }}
                    data-testid={`menu-item-col-${col.id}`}
                  >
                    <Checkbox
                      label={col.label}
                      checked={visibleColumns[col.id]}
                      onChange={() => {}}
                      size="xs"
                      data-testid={`checkbox-col-${col.id}`}
                      style={{ pointerEvents: "none" }}
                    />
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>

            <Button
              variant="outline"
              color="secondary"
              size="xs"
              leftSection={<FontAwesomeIcon icon={faFileCsv} />}
              onClick={handleExportCsv}
              disabled={sessions.length === 0}
              data-testid="btn-export-csv"
            >
              Exportar CSV
            </Button>

            <Button
              variant="outline"
              color="danger"
              size="xs"
              leftSection={<FontAwesomeIcon icon={faTrash} />}
              onClick={() => setClearModalOpen(true)}
              data-testid="btn-limpar-concluidas"
            >
              Apagar concluídas
            </Button>
          </Group>
        </Group>

        {/* DataTable */}
        {isError && (
          <div role="alert">
            Falha ao carregar as sessões.{" "}
            <Button onClick={() => refetch()}>Tentar novamente</Button>
          </div>
        )}
        <DataTable
          data={sessions}
          columns={activeColumns}
          loading={isLoading}
          emptyMessage={
            debouncedSearch.trim() || ativasOnly
              ? "Nenhuma sessão encontrada para os filtros aplicados."
              : "Sem sessões registadas no sistema."
          }
          ariaLabel="Tabela de sessões e execuções"
          loadingMessage="A carregar sessões…"
        />

        {/* Pagination */}
        <PageControl
          count={pageCount}
          index={pageIndex}
          size={pageSize}
          total={totalCount}
          goto={setPageIndex}
          loading={isLoading}
        />
      </Stack>

      {/* Confirmation Modal for Clearing Completed Sessions */}
      <Modal
        opened={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        title="Apagar sessões concluídas"
        size="sm"
        centered
        data-testid="modal-clear-concluidas"
      >
        <Stack gap="md">
          <Text size="sm">
            Esta ação apaga permanentemente todas as sessões terminadas,
            incluindo os resumos e as estatísticas. A limpeza automática de
            detalhes após 30 dias preserva esses dados.
          </Text>

          <Group justify="flex-end" gap="xs">
            <Button
              variant="subtle"
              color="secondary"
              size="xs"
              onClick={() => setClearModalOpen(false)}
              data-testid="btn-cancel-clear"
            >
              Cancelar
            </Button>
            <Button
              color="danger"
              size="xs"
              loading={clearMutation.isPending}
              onClick={() => clearMutation.mutate()}
              data-testid="btn-confirm-clear"
            >
              Limpar Sessões
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
