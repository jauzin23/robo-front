import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CloseButton,
  Group,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheckCircle,
  faCube,
  faPlus,
  faRotateRight,
  faSearch,
  faServer,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteModel,
  deleteServidor,
  listServidores,
  servidorKeys,
  updateServidor,
  type Modelo,
  type Servidor,
} from "../api";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import { Page } from "../components/Page";
import {
  CreateServidorModal,
  EditServidorModal,
  ModeloUploadModal,
  ServidorCard,
} from "../features/servidores";

type StatusFilter =
  "todos" | "ativos" | "inativos" | "com_modelos" | "sem_modelos";

export function Servidores() {
  const queryClient = useQueryClient();

  // Estados de pesquisa e filtros
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("todos");

  // Estados dos Modais
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<Servidor | null>(null);
  const [uploadServer, setUploadServer] = useState<Servidor | null>(null);

  // Estados de Confirmação de Eliminação
  const [deletingServer, setDeletingServer] = useState<Servidor | null>(null);
  const [deletingModel, setDeletingModel] = useState<{
    server: Servidor;
    model: Modelo;
  } | null>(null);

  // Consulta de servidores
  const {
    data: servidores = [],
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: servidorKeys.list(),
    queryFn: listServidores,
  });

  // Mutação para apagar servidor
  const deleteServerMutation = useMutation({
    mutationFn: (id: string) => deleteServidor(id),
    onSuccess: () => {
      notifications.show({
        title: "Servidor Removido",
        message: `O servidor "${deletingServer?.name}" foi removido com sucesso.`,
        color: "success",
      });
      setDeletingServer(null);
      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao remover servidor.";
      notifications.show({
        title: "Erro ao Remover Servidor",
        message: msg,
        color: "danger",
      });
    },
  });

  // Mutação para apagar modelo
  const deleteModelMutation = useMutation({
    mutationFn: ({
      serverId,
      modelId,
    }: {
      serverId: string;
      modelId: string;
    }) => deleteModel(serverId, modelId),
    onSuccess: () => {
      notifications.show({
        title: "Modelo Removido",
        message: `O modelo v${deletingModel?.model.version} foi removido com sucesso.`,
        color: "success",
      });
      setDeletingModel(null);
      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao remover modelo.";
      notifications.show({
        title: "Erro ao Remover Modelo",
        message: msg,
        color: "danger",
      });
    },
  });

  // Mutação rápida para alternar estado ativo
  const toggleAtivoMutation = useMutation({
    mutationFn: ({ id, ativo }: { id: string; ativo: boolean }) =>
      updateServidor(id, { ativo }),
    onSuccess: (_, variables) => {
      notifications.show({
        title: variables.ativo ? "Servidor Ativado" : "Servidor Desativado",
        message: `Estado do servidor atualizado para ${variables.ativo ? "ativo" : "inativo"}.`,
        color: variables.ativo ? "success" : "secondary",
      });
      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro ao atualizar estado do servidor.";
      notifications.show({
        title: "Erro",
        message: msg,
        color: "danger",
      });
    },
  });

  // Filtragem dos servidores
  const filteredServidores = useMemo(() => {
    return servidores.filter((srv) => {
      // Filtro de texto por nome ou ID
      const query = search.trim().toLowerCase();
      if (query) {
        const matchesName = srv.name.toLowerCase().includes(query);
        const matchesId = srv.id.toLowerCase().includes(query);
        if (!matchesName && !matchesId) return false;
      }

      // Filtro de estado
      const modelosCount = srv.modelos?.length ?? 0;
      if (filter === "ativos") return srv.ativo;
      if (filter === "inativos") return !srv.ativo;
      if (filter === "com_modelos") return modelosCount > 0;
      if (filter === "sem_modelos") return modelosCount === 0;

      return true;
    });
  }, [servidores, search, filter]);

  // Estatísticas calculadas
  const stats = useMemo(() => {
    const total = servidores.length;
    const ativos = servidores.filter((s) => s.ativo).length;
    const inativos = total - ativos;
    const totalModelos = servidores.reduce(
      (acc, s) => acc + (s.modelos?.length ?? 0),
      0,
    );
    return { total, ativos, inativos, totalModelos };
  }, [servidores]);

  const pageActions = (
    <Group gap="xs">
      <Button
        variant="default"
        leftSection={
          <FontAwesomeIcon
            icon={faRotateRight}
            spin={isFetching && !isLoading}
          />
        }
        onClick={() => refetch()}
        disabled={isFetching}
        data-testid="btn-refresh-servidores"
      >
        Atualizar
      </Button>

      <Button
        color="brand"
        leftSection={<FontAwesomeIcon icon={faPlus} />}
        onClick={() => setCreateModalOpen(true)}
        data-testid="btn-novo-servidor"
      >
        Novo Servidor
      </Button>
    </Group>
  );

  return (
    <Page title="Gestão de Servidores e Modelos" actions={pageActions}>
      <Stack gap="lg" mt="md">
        {/* Painel de Métricas Rápidas */}
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md">
          <Card
            withBorder
            p="sm"
            radius="sm"
            data-testid="stat-total-servidores"
          >
            <Group justify="space-between">
              <Text size="xs" c="dimmed" fw={600}>
                TOTAL SERVIDORES
              </Text>
              <FontAwesomeIcon icon={faServer} style={{ opacity: 0.5 }} />
            </Group>
            <Text fw={700} size="xl" mt={4}>
              {stats.total}
            </Text>
          </Card>

          <Card
            withBorder
            p="sm"
            radius="sm"
            data-testid="stat-servidores-ativos"
          >
            <Group justify="space-between">
              <Text size="xs" c="dimmed" fw={600}>
                SERVIDORES ATIVOS
              </Text>
              <FontAwesomeIcon
                icon={faCheckCircle}
                style={{ color: "var(--mantine-color-green-6)" }}
              />
            </Group>
            <Text fw={700} size="xl" mt={4} c="success">
              {stats.ativos}
            </Text>
          </Card>

          <Card
            withBorder
            p="sm"
            radius="sm"
            data-testid="stat-servidores-inativos"
          >
            <Group justify="space-between">
              <Text size="xs" c="dimmed" fw={600}>
                INATIVOS
              </Text>
              <Badge color="secondary" size="xs">
                OFF
              </Badge>
            </Group>
            <Text fw={700} size="xl" mt={4} c="dimmed">
              {stats.inativos}
            </Text>
          </Card>

          <Card withBorder p="sm" radius="sm" data-testid="stat-total-modelos">
            <Group justify="space-between">
              <Text size="xs" c="dimmed" fw={600}>
                MODELOS YOLO
              </Text>
              <FontAwesomeIcon
                icon={faCube}
                style={{ color: "var(--mantine-color-brand-5)" }}
              />
            </Group>
            <Text fw={700} size="xl" mt={4} c="brand">
              {stats.totalModelos}
            </Text>
          </Card>
        </SimpleGrid>

        {/* Barra de Pesquisa e Filtros */}
        <Group justify="space-between" align="center" wrap="wrap" gap="md">
          <TextInput
            placeholder="Procurar servidor por nome ou ID..."
            leftSection={<FontAwesomeIcon icon={faSearch} />}
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            rightSection={
              search ? (
                <CloseButton
                  aria-label="Limpar pesquisa"
                  onClick={() => setSearch("")}
                  size="sm"
                />
              ) : null
            }
            style={{ flex: 1, minWidth: 260 }}
            data-testid="input-search-servidores"
          />

          <SegmentedControl
            size="sm"
            value={filter}
            onChange={(val) => setFilter(val as StatusFilter)}
            data={[
              { label: "Todos", value: "todos" },
              { label: "Ativos", value: "ativos" },
              { label: "Inativos", value: "inativos" },
              { label: "Com Modelos", value: "com_modelos" },
              { label: "Sem Modelos", value: "sem_modelos" },
            ]}
            data-testid="segment-filter-status"
          />
        </Group>

        {/* Grelha de Servidores ou Estados de Carregamento / Vazio */}
        {isLoading ? (
          <SimpleGrid
            cols={{ base: 1, md: 2, xl: 3 }}
            spacing="md"
            data-testid="servers-loading-grid"
          >
            <Skeleton height={260} radius="sm" />
            <Skeleton height={260} radius="sm" />
            <Skeleton height={260} radius="sm" />
          </SimpleGrid>
        ) : filteredServidores.length === 0 ? (
          <EmptyState
            icon={faServer}
            title={
              servidores.length === 0
                ? "Nenhum servidor configurado"
                : "Nenhum servidor encontrado"
            }
            description={
              servidores.length === 0
                ? "Comece por registar um servidor de GTA FiveM para associar modelos neurais de visão computacional."
                : "Não foram encontrados servidores que correspondam aos filtros ou termo de pesquisa."
            }
            action={
              servidores.length === 0 ? (
                <Button
                  color="brand"
                  leftSection={<FontAwesomeIcon icon={faPlus} />}
                  onClick={() => setCreateModalOpen(true)}
                >
                  Adicionar Primeiro Servidor
                </Button>
              ) : (
                <Button
                  variant="subtle"
                  onClick={() => {
                    setSearch("");
                    setFilter("todos");
                  }}
                >
                  Limpar Filtros
                </Button>
              )
            }
          />
        ) : (
          <SimpleGrid
            cols={{ base: 1, md: 2, xl: 3 }}
            spacing="md"
            data-testid="servidores-grid"
          >
            {filteredServidores.map((srv) => (
              <ServidorCard
                key={srv.id}
                servidor={srv}
                onUploadModel={(s) => setUploadServer(s)}
                onEditServidor={(s) => setEditingServer(s)}
                onDeleteServidor={(s) => setDeletingServer(s)}
                onDeleteModel={(s, m) =>
                  setDeletingModel({ server: s, model: m })
                }
                onToggleAtivo={(s, novoAtivo) =>
                  toggleAtivoMutation.mutate({ id: s.id, ativo: novoAtivo })
                }
              />
            ))}
          </SimpleGrid>
        )}
      </Stack>

      {/* Modal de Criação de Servidor */}
      <CreateServidorModal
        opened={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />

      {/* Modal de Edição de Servidor */}
      <EditServidorModal
        opened={editingServer !== null}
        onClose={() => setEditingServer(null)}
        servidor={editingServer}
      />

      {/* Modal de Upload de Modelo YOLO */}
      <ModeloUploadModal
        opened={uploadServer !== null}
        onClose={() => setUploadServer(null)}
        servidor={uploadServer}
      />

      {/* Confirmação de Eliminação de Servidor */}
      {deletingServer && (
        <ConfirmModal
          opened={true}
          onClose={() => setDeletingServer(null)}
          title="Apagar Servidor"
          description={
            <Stack gap="xs">
              <Text size="sm">
                Tem a certeza de que deseja apagar o servidor{" "}
                <strong>{deletingServer.name}</strong> ({deletingServer.id})?
              </Text>
              <Text size="xs" c="dimmed">
                Todos os modelos YOLO e configurações associadas a este servidor
                serão permanentemente removidos.
              </Text>
            </Stack>
          }
          confirmLabel="Apagar Servidor"
          variant="danger"
          loading={deleteServerMutation.isPending}
          onConfirm={() => {
            deleteServerMutation.mutate(deletingServer.id);
          }}
        />
      )}

      {/* Confirmação de Eliminação de Modelo */}
      {deletingModel && (
        <ConfirmModal
          opened={true}
          onClose={() => setDeletingModel(null)}
          title="Apagar Modelo YOLO"
          description={
            <Text size="sm">
              Tem a certeza de que deseja apagar o modelo{" "}
              <strong>v{deletingModel.model.version}</strong> (
              {deletingModel.model.filename}) do servidor{" "}
              <strong>{deletingModel.server.name}</strong>?
            </Text>
          }
          confirmLabel="Apagar Modelo"
          variant="danger"
          loading={deleteModelMutation.isPending}
          onConfirm={() => {
            deleteModelMutation.mutate({
              serverId: deletingModel.server.id,
              modelId: deletingModel.model.id,
            });
          }}
        />
      )}
    </Page>
  );
}
