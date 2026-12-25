import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Code,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faChevronDown,
  faChevronUp,
  faCopy,
  faDownload,
  faFilter,
  faRotate,
  faSearch,
  faShieldHalved,
  faTimes,
} from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { auditoriaKeys, listAuditoriaLogs, type LogAuditoria } from "../api";
import { DataTable, type Column } from "../components/DataTable";
import { Page } from "../components/Page";
import { PageControl } from "../components/PageControl";
import { copyToClipboard } from "../utils/clipboard";
import { exportTableToCSV, type CsvColumn } from "../utils/exportCsv";

export function getActionCategory(action: string): {
  color: string;
  label: string;
} {
  const act = action.toUpperCase();
  if (act.includes("CRIAR") || act.includes("RENOVAR")) {
    return { color: "success", label: action };
  }
  if (
    act.includes("PARAR") ||
    act.includes("PAUSAR") ||
    act.includes("DESATIVAR")
  ) {
    return { color: "warning", label: action };
  }
  if (
    act.includes("RESET") ||
    act.includes("ALTERAR") ||
    act.includes("EDITAR") ||
    act.includes("CONFIGURACAO")
  ) {
    return { color: "yellow", label: action };
  }
  if (
    act.includes("ELIMINAR") ||
    act.includes("REVOGAR") ||
    act.includes("DELETE") ||
    act.includes("BLOQUEAR")
  ) {
    return { color: "danger", label: action };
  }
  if (
    act.includes("LOGIN") ||
    act.includes("LOGOUT") ||
    act.includes("ACESSO") ||
    act.includes("AUTH")
  ) {
    return { color: "info", label: action };
  }
  return { color: "secondary", label: action };
}

export function formatActionBadge(acao: string) {
  const { color } = getActionCategory(acao);
  return (
    <Badge color={color} variant="filled" size="sm">
      {acao}
    </Badge>
  );
}

export function formatAuditDate(dateString?: string | null): string {
  if (!dateString) return "—";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return `${d.toLocaleDateString("pt-PT")} às ${d.toLocaleTimeString("pt-PT")}`;
  } catch {
    return dateString;
  }
}

export function formatDetailsContent(detalhes?: string | null): {
  isJson: boolean;
  content: string;
} {
  if (!detalhes) return { isJson: false, content: "—" };
  try {
    const parsed = JSON.parse(detalhes);
    return { isJson: true, content: JSON.stringify(parsed, null, 2) };
  } catch {
    return { isJson: false, content: detalhes };
  }
}

const PAGE_SIZE = 15;

const CATEGORY_OPTIONS = [
  { value: "todas", label: "Todas as Ações" },
  { value: "criacao", label: "Criação & Renovação (Verde)" },
  { value: "sessoes", label: "Sessões & Pausas (Laranja)" },
  { value: "parametros", label: "HWID & Parâmetros (Amarelo)" },
  { value: "eliminacao", label: "Eliminações & Revogações (Vermelho)" },
  { value: "acessos", label: "Acessos & Sessões (Azul)" },
];

export function Auditoria() {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 250);
  const [categoryFilter, setCategoryFilter] = useState("todas");
  const [pageIndex, setPageIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: auditoriaKeys.lists(),
    queryFn: () => listAuditoriaLogs({ limit: 500 }),
  });

  const logs = useMemo(() => data?.rows ?? [], [data?.rows]);

  // Reset page index on search or filter change
  useEffect(() => {
    setPageIndex(0);
  }, [debouncedSearch, categoryFilter]);

  // Filter logs by debounced search and category
  const filteredLogs = useMemo(() => {
    return logs.filter((item) => {
      // Category filter
      if (categoryFilter !== "todas") {
        const cat = getActionCategory(item.acao).color;
        if (categoryFilter === "criacao" && cat !== "success") return false;
        if (categoryFilter === "sessoes" && cat !== "warning") return false;
        if (categoryFilter === "parametros" && cat !== "yellow") return false;
        if (categoryFilter === "eliminacao" && cat !== "danger") return false;
        if (categoryFilter === "acessos" && cat !== "info") return false;
      }

      // Search filter
      if (!debouncedSearch) return true;
      const q = debouncedSearch.toLowerCase().trim();
      return (
        item.acao.toLowerCase().includes(q) ||
        (item.id_administrador &&
          item.id_administrador.toLowerCase().includes(q)) ||
        (item.id_utilizador_afetado &&
          item.id_utilizador_afetado.toLowerCase().includes(q)) ||
        (item.detalhes && item.detalhes.toLowerCase().includes(q)) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [logs, categoryFilter, debouncedSearch]);

  // Paginated logs
  const paginatedLogs = useMemo(() => {
    const start = pageIndex * PAGE_SIZE;
    return filteredLogs.slice(start, start + PAGE_SIZE);
  }, [filteredLogs, pageIndex]);

  const pageCount = Math.ceil(filteredLogs.length / PAGE_SIZE);

  // Copy details helper
  async function handleCopyDetails(item: LogAuditoria) {
    const textToCopy = item.detalhes || JSON.stringify(item, null, 2);
    const ok = await copyToClipboard(textToCopy);
    if (ok) {
      setCopiedId(item.id);
      notifications.show({
        title: "Copiado",
        message: "Detalhes do registo de auditoria copiados.",
        color: "success",
      });
      setTimeout(() => setCopiedId(null), 2000);
    }
  }

  // Export CSV
  function handleExportCsv() {
    const columns: CsvColumn<LogAuditoria>[] = [
      { id: "id", header: "ID" },
      { id: "acao", header: "Ação" },
      {
        id: "criado_em",
        header: "Data",
        getValue: (item) => formatAuditDate(item.criado_em),
      },
      {
        id: "id_administrador",
        header: "Administrador",
        getValue: (item) => item.id_administrador || "—",
      },
      {
        id: "id_utilizador_afetado",
        header: "Utilizador Afetado",
        getValue: (item) => item.id_utilizador_afetado || "—",
      },
      {
        id: "detalhes",
        header: "Detalhes",
        getValue: (item) => item.detalhes || "—",
      },
    ];

    exportTableToCSV(
      filteredLogs,
      columns,
      `auditoria-${new Date().toISOString().slice(0, 10)}.csv`,
    );

    notifications.show({
      title: "Exportação Concluída",
      message: `${filteredLogs.length} registos de auditoria exportados para CSV.`,
      color: "success",
    });
  }

  // DataTable columns definition
  const columns: Column<LogAuditoria>[] = [
    {
      id: "acao",
      header: "Ação",
      render: (item) => formatActionBadge(item.acao),
    },
    {
      id: "criado_em",
      header: "Data",
      render: (item) => (
        <Tooltip label={item.criado_em} withArrow position="top-start">
          <Text size="sm">{formatAuditDate(item.criado_em)}</Text>
        </Tooltip>
      ),
    },
    {
      id: "id_administrador",
      header: "Administrador",
      render: (item) =>
        item.id_administrador ? (
          <Badge variant="light" color="gray" size="sm">
            {item.id_administrador}
          </Badge>
        ) : (
          <Text size="sm" c="dimmed">
            —
          </Text>
        ),
    },
    {
      id: "id_utilizador_afetado",
      header: "Utilizador Afetado",
      render: (item) =>
        item.id_utilizador_afetado ? (
          <Badge variant="outline" color="brand" size="sm">
            {item.id_utilizador_afetado}
          </Badge>
        ) : (
          <Text size="sm" c="dimmed">
            —
          </Text>
        ),
    },
    {
      id: "detalhes",
      header: "Detalhes",
      render: (item) => {
        const preview = item.detalhes
          ? item.detalhes.length > 55
            ? `${item.detalhes.substring(0, 55)}…`
            : item.detalhes
          : "—";
        const isExpanded = expandedId === item.id;

        return (
          <Group gap="xs" wrap="nowrap">
            <Text
              size="sm"
              truncate
              style={{ maxWidth: 320 }}
              title={item.detalhes || undefined}
            >
              {preview}
            </Text>
            {item.detalhes && (
              <ActionIcon
                variant="subtle"
                size="sm"
                color="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedId(isExpanded ? null : item.id);
                }}
                aria-label={
                  isExpanded ? "Recolher detalhes" : "Expandir detalhes"
                }
                title={isExpanded ? "Recolher" : "Expandir JSON/detalhes"}
              >
                <FontAwesomeIcon
                  icon={isExpanded ? faChevronUp : faChevronDown}
                />
              </ActionIcon>
            )}
          </Group>
        );
      },
    },
  ];

  // Header actions
  const headerActions = (
    <Group gap="xs">
      <Button
        variant="default"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faRotate} spin={isFetching} />}
        onClick={() => refetch()}
        disabled={isFetching}
      >
        Atualizar
      </Button>
      <Button
        variant="light"
        size="xs"
        color="brand"
        leftSection={<FontAwesomeIcon icon={faDownload} />}
        onClick={handleExportCsv}
        disabled={filteredLogs.length === 0}
      >
        Exportar CSV
      </Button>
    </Group>
  );

  return (
    <Page title="Auditoria do Sistema" actions={headerActions}>
      <Stack gap="md">
        {/* Metric summary cards */}
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
          <Card withBorder p="sm" radius="md">
            <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
              Total de Registos
            </Text>
            <Text size="xl" fw={700}>
              {logs.length}
            </Text>
          </Card>
          <Card withBorder p="sm" radius="md">
            <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
              Registos Filtrados
            </Text>
            <Text size="xl" fw={700}>
              {filteredLogs.length}
            </Text>
          </Card>
          <Card withBorder p="sm" radius="md">
            <Group justify="space-between" align="center">
              <div>
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Segurança & Conformidade
                </Text>
                <Text size="sm" fw={600} c="success">
                  Monitorização Ativa
                </Text>
              </div>
              <FontAwesomeIcon
                icon={faShieldHalved}
                size="lg"
                color="#06b6d4"
              />
            </Group>
          </Card>
        </SimpleGrid>

        {/* Filter and Search Bar */}
        <Card withBorder p="sm" radius="md">
          <Group gap="sm" wrap="wrap">
            <TextInput
              placeholder="Pesquisar por ação, administrador, utilizador ou detalhes…"
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              leftSection={<FontAwesomeIcon icon={faSearch} />}
              rightSection={
                search ? (
                  <ActionIcon
                    variant="transparent"
                    color="gray"
                    onClick={() => setSearch("")}
                    aria-label="Limpar pesquisa"
                    size="sm"
                  >
                    <FontAwesomeIcon icon={faTimes} />
                  </ActionIcon>
                ) : null
              }
              style={{ flex: 1, minWidth: 260 }}
            />
            <Select
              data={CATEGORY_OPTIONS}
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val || "todas")}
              leftSection={<FontAwesomeIcon icon={faFilter} />}
              style={{ width: 260 }}
              allowDeselect={false}
            />
          </Group>
        </Card>

        {/* DataTable & Expandable Details */}
        <Card withBorder p={0} radius="md">
          <DataTable
            data={paginatedLogs}
            columns={columns}
            loading={isLoading}
            emptyMessage="Nenhum registo de auditoria encontrado."
            ariaLabel="Tabela de Auditoria do Sistema"
            onRowClick={(item) =>
              setExpandedId((current) => (current === item.id ? null : item.id))
            }
            details={(item) => {
              if (expandedId !== item.id) return null;
              const formatted = formatDetailsContent(item.detalhes);

              return (
                <Paper p="sm" withBorder bg="gray.0" m="xs" radius="sm">
                  <Group justify="space-between" mb="xs">
                    <Group gap="xs">
                      <Text size="xs" fw={700} c="dimmed">
                        DETALHES DO EVENTO: {item.id}
                      </Text>
                      {formatted.isJson && (
                        <Badge size="xs" variant="light" color="info">
                          JSON
                        </Badge>
                      )}
                    </Group>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      leftSection={
                        <FontAwesomeIcon
                          icon={copiedId === item.id ? faCheck : faCopy}
                        />
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyDetails(item);
                      }}
                    >
                      {copiedId === item.id ? "Copiado" : "Copiar"}
                    </Button>
                  </Group>
                  <Code
                    block
                    data-testid={`audit-details-code-${item.id}`}
                    style={{
                      maxHeight: 250,
                      overflowY: "auto",
                      whiteSpace: "pre-wrap",
                      fontSize: 12,
                    }}
                  >
                    {formatted.content}
                  </Code>
                </Paper>
              );
            }}
          />
          <div style={{ padding: "0 1rem" }}>
            <PageControl
              count={pageCount}
              index={pageIndex}
              size={PAGE_SIZE}
              total={filteredLogs.length}
              goto={(idx) => setPageIndex(idx)}
              loading={isLoading}
            />
          </div>
        </Card>
      </Stack>
    </Page>
  );
}
