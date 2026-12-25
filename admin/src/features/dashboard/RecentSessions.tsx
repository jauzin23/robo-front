import { Button as OpenButton } from "../../components/ui/button";
import { Badge, Button, Group, Paper, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faStop } from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { listSessoes, pararSessao, sessaoKeys, type Sessao } from "../../api";
import { DataTable, type Column } from "../../components/DataTable";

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

export function getSessionStatusBadge(sessao: Sessao) {
  if (sessao.tem_erro || sessao.estado === "erro") {
    return (
      <Badge color="danger" variant="light" size="xs">
        Erro
      </Badge>
    );
  }
  if (sessao.estado === "ativa") {
    return (
      <Badge color="brand" variant="light" size="xs">
        Ativa
      </Badge>
    );
  }
  return (
    <Badge color="secondary" variant="light" size="xs">
      Concluída
    </Badge>
  );
}

export interface RecentSessionsProps {
  initialData?: Sessao[];
}

export function RecentSessions({ initialData }: RecentSessionsProps) {
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: sessaoKeys.list({ limit: 6 }),
    queryFn: () => listSessoes({ limit: 6 }),
    refetchInterval: 15000,
    initialData: initialData
      ? { rows: initialData, total: initialData.length }
      : undefined,
  });

  const pararMutation = useMutation({
    mutationFn: async (id: string) => {
      return pararSessao(id, true);
    },
    onSuccess: () => {
      notifications.show({
        title: "Sessão interrompida",
        message: "Ordem de paragem enviada com sucesso.",
        color: "success",
      });
      queryClient.invalidateQueries({ queryKey: sessaoKeys.all });
    },
    onError: (error: any) => {
      notifications.show({
        title: "Erro ao parar sessão",
        message: error?.message || "Ocorreu um erro ao tentar parar a sessão.",
        color: "danger",
      });
    },
  });

  const sessions = data?.rows ?? [];

  const columns: Column<Sessao>[] = [
    {
      id: "utilizador",
      header: "Utilizador",
      render: (item) => (
        <Text size="sm" fw={600}>
          {item.nome_utilizador || item.utilizador_id || "Anónimo"}
        </Text>
      ),
    },
    {
      id: "servidor",
      header: "Servidor",
      render: (item) => (
        <Text size="sm" c="dimmed">
          {item.servidor || "—"}
        </Text>
      ),
    },
    {
      id: "duracao",
      header: "Duração",
      render: (item) => (
        <Text size="sm">{formatSessionDuration(item.duracao_segundos)}</Text>
      ),
    },
    {
      id: "cocos",
      header: "Cócós Recolhidos",
      render: (item) => (
        <Text size="sm" fw={700} c="brand.7">
          {(item.acoes_recolhidas ?? 0).toLocaleString("pt-PT")}
        </Text>
      ),
    },
    {
      id: "estado",
      header: "Estado",
      render: (item) => getSessionStatusBadge(item),
    },
    {
      id: "acoes",
      header: "Ações",
      render: (item) => (
        <Group gap="xs" wrap="nowrap">
          <OpenButton variant="link" size="sm" asChild>
            <Link to={"/sessoes/" + item.id}>Abrir →</Link>
          </OpenButton>
          {item.estado === "ativa" && (
            <Button
              size="xs"
              color="danger"
              variant="light"
              leftSection={<FontAwesomeIcon icon={faStop} />}
              loading={
                pararMutation.isPending && pararMutation.variables === item.id
              }
              onClick={() => pararMutation.mutate(item.id)}
              data-testid={`btn-parar-${item.id}`}
            >
              Parar
            </Button>
          )}
        </Group>
      ),
    },
  ];

  return (
    <Paper withBorder p="md" radius="sm" data-testid="recent-sessions-panel">
      <Group
        justify="space-between"
        align="center"
        mb="sm"
        wrap="wrap"
        gap="xs"
      >
        <div>
          <Text fw={600} size="sm">
            Últimas Sessões
          </Text>
          <Text size="xs" c="dimmed">
            Últimos 6 registos em tempo real (atualiza a cada 15s)
          </Text>
        </div>

        <Button
          component={Link}
          to="/sessoes"
          variant="subtle"
          size="xs"
          rightSection={<FontAwesomeIcon icon={faArrowRight} />}
        >
          Ver todas
        </Button>
      </Group>

      <DataTable
        data={sessions}
        columns={columns}
        loading={isLoading}
        emptyMessage={
          isError
            ? "Não foi possível carregar as sessões."
            : "Sem sessões registadas recentemente."
        }
        ariaLabel="Tabela das últimas sessões"
      />
    </Paper>
  );
}
