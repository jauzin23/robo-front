import { useMemo, useState } from "react";
import {
  ActionIcon,
  Avatar,
  Badge,
  Button,
  Card,
  Code,
  Group,
  Menu,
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
  faBan,
  faCheck,
  faCopy,
  faEllipsisVertical,
  faLock,
  faRotateRight,
  faSearch,
  faTrash,
  faUnlock,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getLicencaStats,
  licencaKeys,
  listLicencas,
  resetHwid,
  type Licenca,
} from "../../api";
import { DataTable, type Column } from "../../components/DataTable";
import { PageControl } from "../../components/PageControl";
import { copyToClipboard } from "../../utils/clipboard";

export interface LicencasTableProps {
  onViewDetails: (licenca: Licenca) => void;
  onRenew: (licenca: Licenca) => void;
  onRevoke: (licenca: Licenca) => void;
  onDelete: (licenca: Licenca) => void;
  onResetHwid?: (licenca: Licenca) => void;
}

const FILTER_OPTIONS = [
  { value: "todos", label: "Todos os Planos" },
  { value: "ativas", label: "Ativas" },
  { value: "expiradas", label: "Expiradas" },
  { value: "vitalicio", label: "Vitalício" },
  { value: "um_mes", label: "1 Mês" },
  { value: "uma_semana", label: "1 Semana" },
  { value: "com_hwid", label: "Com HWID" },
];

const PAGE_SIZE = 15;

export function formatPlanBadge(tipo: string) {
  switch (tipo) {
    case "vitalicio":
      return <Badge color="brand">Vitalício</Badge>;
    case "um_mes":
      return <Badge color="info">1 Mês</Badge>;
    case "uma_semana":
      return <Badge color="warning">1 Semana</Badge>;
    default:
      return <Badge color="secondary">{tipo}</Badge>;
  }
}

export function formatStatusBadge(lic: Licenca) {
  if (lic.bloqueado) {
    return <Badge color="danger">Bloqueado</Badge>;
  }
  if (lic.status === "expirada") {
    return <Badge color="danger">Expirada</Badge>;
  }
  if (lic.status === "vitalicio" || lic.chave_tipo === "vitalicio") {
    return <Badge color="brand">Vitalício</Badge>;
  }
  return <Badge color="success">Ativa</Badge>;
}

export function formatExpiration(dateString?: string | null) {
  if (!dateString) return "Sem Expiração";
  try {
    return new Date(dateString).toLocaleDateString("pt-PT");
  } catch {
    return dateString;
  }
}

export function LicencasTable({
  onViewDetails,
  onRenew,
  onRevoke,
  onDelete,
  onResetHwid,
}: LicencasTableProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 250);
  const [planFilter, setPlanFilter] = useState("todos");
  const [pageIndex, setPageIndex] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Stats query
  const { data: stats } = useQuery({
    queryKey: licencaKeys.stats(),
    queryFn: getLicencaStats,
  });

  // Licencas list query
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: licencaKeys.lists(),
    queryFn: () => listLicencas({ limit: 500 }),
  });

  const licencas = data?.rows ?? [];

  // Reset HWID mutation
  const resetHwidMutation = useMutation({
    mutationFn: (id: string) => resetHwid(id),
    onSuccess: () => {
      notifications.show({
        title: "HWID Libertado",
        message: "O identificador de hardware foi desvinculado com sucesso.",
        color: "success",
      });
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Erro ao libertar HWID.";
      notifications.show({
        title: "Erro",
        message: msg,
        color: "danger",
      });
    },
  });

  async function handleCopyKey(chave: string) {
    const ok = await copyToClipboard(chave);
    if (ok) {
      setCopiedKey(chave);
      notifications.show({
        title: "Chave Copiada",
        message: "Chave copiada para a área de transferência.",
        color: "success",
      });
      setTimeout(() => setCopiedKey(null), 2000);
    }
  }

  // Filtered dataset
  const filteredData = useMemo(() => {
    return licencas.filter((item) => {
      // Plan / Status filter
      if (planFilter === "ativas") {
        if (item.status === "expirada" || item.bloqueado) return false;
      } else if (planFilter === "expiradas") {
        if (item.status !== "expirada") return false;
      } else if (planFilter === "vitalicio") {
        if (item.chave_tipo !== "vitalicio" && item.status !== "vitalicio")
          return false;
      } else if (planFilter === "um_mes") {
        if (item.chave_tipo !== "um_mes") return false;
      } else if (planFilter === "uma_semana") {
        if (item.chave_tipo !== "uma_semana") return false;
      } else if (planFilter === "com_hwid") {
        if (!item.hwid) return false;
      }

      // Search filter
      if (!debouncedSearch) return true;
      const q = debouncedSearch.toLowerCase();
      return (
        item.nome_utilizador?.toLowerCase().includes(q) ||
        item.chave?.toLowerCase().includes(q) ||
        item.id?.toLowerCase().includes(q) ||
        (item.hwid && item.hwid.toLowerCase().includes(q))
      );
    });
  }, [licencas, planFilter, debouncedSearch]);

  // Paginated slice
  const paginatedData = useMemo(() => {
    const start = pageIndex * PAGE_SIZE;
    return filteredData.slice(start, start + PAGE_SIZE);
  }, [filteredData, pageIndex]);

  const pageCount = Math.ceil(filteredData.length / PAGE_SIZE);

  // Columns definition
  const columns: Column<Licenca>[] = [
    {
      id: "utilizador",
      header: "Utilizador",
      render: (lic) => {
        const initials = lic.nome_utilizador
          ? lic.nome_utilizador.slice(0, 2).toUpperCase()
          : "??";
        return (
          <Group gap="sm" wrap="nowrap">
            <Avatar size="sm" radius="xl" color="brand">
              {initials}
            </Avatar>
            <Stack gap={2}>
              <Text size="sm" fw={600}>
                {lic.nome_utilizador}
              </Text>
              <Text size="11px" c="dimmed" ff="monospace">
                {lic.id}
              </Text>
            </Stack>
          </Group>
        );
      },
    },
    {
      id: "chave",
      header: "Chave",
      render: (lic) => {
        const isCopied = copiedKey === lic.chave;
        const masked = `••••${lic.chave.slice(-6)}`;
        return (
          <Group gap="xs" wrap="nowrap">
            <Code style={{ fontSize: "12px" }}>{masked}</Code>
            <Tooltip label={isCopied ? "Copiado!" : "Copiar Chave"}>
              <ActionIcon
                size="xs"
                variant="subtle"
                color={isCopied ? "success" : "gray"}
                aria-label={`Copiar Chave ${lic.nome_utilizador}`}
                data-testid={`btn-copy-key-${lic.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopyKey(lic.chave);
                }}
              >
                <FontAwesomeIcon icon={isCopied ? faCheck : faCopy} />
              </ActionIcon>
            </Tooltip>
          </Group>
        );
      },
    },
    {
      id: "hwid",
      header: "HWID",
      render: (lic) => {
        if (!lic.hwid) {
          return (
            <Badge size="xs" color="secondary">
              Livre
            </Badge>
          );
        }
        return (
          <Group gap="xs" wrap="nowrap">
            <Badge
              size="xs"
              color="info"
              leftSection={<FontAwesomeIcon icon={faLock} size="xs" />}
            >
              {lic.hwid.slice(0, 8)}…
            </Badge>
            <Tooltip label="Reset HWID">
              <ActionIcon
                size="xs"
                variant="light"
                color="brand"
                aria-label={`Reset HWID ${lic.nome_utilizador}`}
                data-testid={`btn-reset-hwid-${lic.id}`}
                loading={resetHwidMutation.isPending}
                onClick={(e) => {
                  e.stopPropagation();
                  if (onResetHwid) {
                    onResetHwid(lic);
                  } else {
                    resetHwidMutation.mutate(lic.id);
                  }
                }}
              >
                <FontAwesomeIcon icon={faUnlock} />
              </ActionIcon>
            </Tooltip>
          </Group>
        );
      },
    },
    {
      id: "plano",
      header: "Plano",
      render: (lic) => formatPlanBadge(lic.chave_tipo),
    },
    {
      id: "estado",
      header: "Estado",
      render: (lic) => formatStatusBadge(lic),
    },
    {
      id: "validade",
      header: "Validade",
      render: (lic) => <Text size="xs">{formatExpiration(lic.expira_em)}</Text>,
    },
    {
      id: "acoes",
      header: "Ações",
      render: (lic) => (
        <Group gap="xs" wrap="nowrap">
          <Button
            size="xs"
            variant="light"
            onClick={(e) => {
              e.stopPropagation();
              onViewDetails(lic);
            }}
            aria-label={`Detalhes ${lic.nome_utilizador}`}
            data-testid={`btn-detalhes-${lic.id}`}
          >
            Detalhes
          </Button>
          <Button
            size="xs"
            variant="light"
            color="brand"
            onClick={(e) => {
              e.stopPropagation();
              onRenew(lic);
            }}
            aria-label={`Renovar ${lic.nome_utilizador}`}
            data-testid={`btn-renovar-${lic.id}`}
          >
            Renovar
          </Button>
          <Menu position="bottom-end" shadow="md">
            <Menu.Target>
              <ActionIcon
                size="sm"
                variant="subtle"
                color="gray"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Mais Ações ${lic.nome_utilizador}`}
                data-testid={`btn-more-${lic.id}`}
              >
                <FontAwesomeIcon icon={faEllipsisVertical} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                color="warning"
                leftSection={<FontAwesomeIcon icon={faBan} />}
                onClick={() => onRevoke(lic)}
                data-testid={`item-revogar-${lic.id}`}
              >
                Revogar
              </Menu.Item>
              <Menu.Item
                color="danger"
                leftSection={<FontAwesomeIcon icon={faTrash} />}
                onClick={() => onDelete(lic)}
                data-testid={`item-apagar-${lic.id}`}
              >
                Apagar
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      ),
    },
  ];

  return (
    <Stack gap="md">
      {/* Stats Summary Pills */}
      <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="xs">
        <Paper
          withBorder
          p="xs"
          radius="sm"
          style={{ cursor: "pointer" }}
          data-testid="stat-total"
          onClick={() => {
            setPlanFilter("todos");
            setPageIndex(0);
          }}
        >
          <Text size="xs" c="dimmed">
            Total Licenças
          </Text>
          <Text fw={700} size="lg">
            {stats?.total ?? licencas.length}
          </Text>
        </Paper>
        <Paper
          withBorder
          p="xs"
          radius="sm"
          style={{ cursor: "pointer" }}
          data-testid="stat-ativas"
          onClick={() => {
            setPlanFilter("ativas");
            setPageIndex(0);
          }}
        >
          <Text size="xs" c="dimmed">
            Ativas
          </Text>
          <Text fw={700} size="lg" c="success">
            {stats?.ativas ??
              licencas.filter((l) => l.status === "ativa").length}
          </Text>
        </Paper>
        <Paper
          withBorder
          p="xs"
          radius="sm"
          style={{ cursor: "pointer" }}
          data-testid="stat-expiradas"
          onClick={() => {
            setPlanFilter("expiradas");
            setPageIndex(0);
          }}
        >
          <Text size="xs" c="dimmed">
            Expiradas
          </Text>
          <Text fw={700} size="lg" c="danger">
            {stats?.expiradas ??
              licencas.filter((l) => l.status === "expirada").length}
          </Text>
        </Paper>
        <Paper
          withBorder
          p="xs"
          radius="sm"
          style={{ cursor: "pointer" }}
          data-testid="stat-vitalicias"
          onClick={() => {
            setPlanFilter("vitalicio");
            setPageIndex(0);
          }}
        >
          <Text size="xs" c="dimmed">
            Vitalícias
          </Text>
          <Text fw={700} size="lg" c="brand">
            {stats?.vitalicias ??
              licencas.filter(
                (l) => l.chave_tipo === "vitalicio" || l.status === "vitalicio",
              ).length}
          </Text>
        </Paper>
        <Paper
          withBorder
          p="xs"
          radius="sm"
          style={{ cursor: "pointer" }}
          data-testid="stat-hwid"
          onClick={() => {
            setPlanFilter("com_hwid");
            setPageIndex(0);
          }}
        >
          <Text size="xs" c="dimmed">
            Com HWID
          </Text>
          <Text fw={700} size="lg" c="info">
            {stats?.com_hwid ?? licencas.filter((l) => Boolean(l.hwid)).length}
          </Text>
        </Paper>
      </SimpleGrid>

      {/* Search and Filters Bar */}
      <Card withBorder radius="sm" p="sm">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Group gap="sm" style={{ flex: 1 }} wrap="wrap">
            <TextInput
              placeholder="Pesquisar por utilizador, chave, ID, HWID..."
              leftSection={<FontAwesomeIcon icon={faSearch} />}
              value={search}
              onChange={(e) => {
                setSearch(e.currentTarget.value);
                setPageIndex(0);
              }}
              style={{ flex: 1, minWidth: 260 }}
              size="sm"
              data-testid="input-search-licencas"
            />
            <Select
              data={FILTER_OPTIONS}
              value={planFilter}
              onChange={(val) => {
                setPlanFilter(val || "todos");
                setPageIndex(0);
              }}
              size="sm"
              style={{ width: 170 }}
              allowDeselect={false}
              data-testid="select-filter-licencas"
            />
          </Group>

          <Button
            size="sm"
            variant="light"
            leftSection={<FontAwesomeIcon icon={faRotateRight} />}
            onClick={() => refetch()}
            loading={isFetching}
            data-testid="btn-refresh-licencas"
          >
            Atualizar
          </Button>
        </Group>
      </Card>

      {/* DataTable */}
      <DataTable
        data={paginatedData}
        columns={columns}
        loading={isLoading}
        emptyMessage={
          debouncedSearch || planFilter !== "todos"
            ? "Nenhuma licença encontrada com os filtros aplicados."
            : "Nenhuma licença registada no sistema."
        }
        ariaLabel="Tabela de Licenças"
        onRowClick={(item) => onViewDetails(item)}
      />

      {/* Pagination */}
      <PageControl
        count={pageCount}
        index={pageIndex}
        size={PAGE_SIZE}
        total={filteredData.length}
        goto={setPageIndex}
        loading={isLoading}
      />
    </Stack>
  );
}
