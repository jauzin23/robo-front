import { useState } from "react";
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  Menu,
  Modal,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faBolt,
  faBroom,
  faBullseye,
  faCamera,
  faChevronDown,
  faClock,
  faDesktop,
  faKey,
  faRotate,
  faServer,
  faStop,
  faTrash,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import {
  deleteSessao,
  getSessaoEvents,
  pararSessao,
  screenshotSessao,
  sessaoKeys,
  type Sessao,
} from "../api";
import { Page } from "../components/Page";
import {
  ScreenshotModal,
  type ScreenshotData,
} from "../features/sessoes/ScreenshotModal";
import {
  formatActionText,
  formatGoalText,
  formatSessionDuration,
  getSessionStatusBadge,
} from "../features/sessoes/SessoesTable";
import { SessionEventsTimeline } from "../features/sessoes/SessionEventsTimeline";

export function getSessionRefetchInterval(
  sessao?: Sessao | null,
): number | false {
  if (sessao?.estado === "ativa") {
    return 5000;
  }
  return false;
}

export function SessaoDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [screenshotData, setScreenshotData] = useState<ScreenshotData | null>(
    null,
  );
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: sessaoKeys.events(id || ""),
    queryFn: () => getSessaoEvents(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      return getSessionRefetchInterval(query.state.data?.sessao);
    },
  });

  const sessao = data?.sessao;
  const events = data?.events ?? [];

  // Stop mutation
  const stopMutation = useMutation({
    mutationFn: async (executeAction: boolean) => {
      if (!sessao) return;
      return pararSessao(sessao.id, executeAction);
    },
    onSuccess: (res, executeAction) => {
      const message = res?.dispatched_realtime
        ? executeAction
          ? "Sessão interrompida e ação final executada no cliente!"
          : "Sessão interrompida instantaneamente no cliente!"
        : "Comando de paragem enviado com sucesso.";

      notifications.show({
        title: "Sessão Parada",
        message,
        color: "success",
      });
      queryClient.invalidateQueries({ queryKey: sessaoKeys.all });
      refetch();
    },
    onError: (err: any) => {
      notifications.show({
        title: "Erro ao parar sessão",
        message: err?.message || "Falha ao enviar comando de paragem.",
        color: "danger",
      });
    },
  });

  // Screenshot mutation
  const screenshotMutation = useMutation({
    mutationFn: async () => {
      if (!sessao) return;
      notifications.show({
        id: `screenshot-req-${sessao.id}`,
        title: "A capturar ecrã...",
        message: "A solicitar imagem ao bot do utilizador em tempo real.",
        loading: true,
        autoClose: false,
      });
      return screenshotSessao(sessao.id);
    },
    onSuccess: (res) => {
      if (!sessao) return;
      notifications.update({
        id: `screenshot-req-${sessao.id}`,
        title: "Captura Obtida",
        message: `Imagem capturada com sucesso em ${res?.duration_ms ?? 0}ms!`,
        color: "success",
        loading: false,
        autoClose: 3000,
      });

      if (res) {
        setScreenshotData({
          screenshot_b64: res.screenshot_b64,
          width: res.width,
          height: res.height,
          duration_ms: res.duration_ms,
          timestamp: new Date().toISOString(),
          windowTitle: sessao.janela_processo || "FiveM",
        });
        setScreenshotModalOpen(true);
      }
    },
    onError: (err: any) => {
      if (!sessao) return;
      const msg = err?.message || "";
      let friendly = msg;
      if (
        msg.includes("504") ||
        msg.toLowerCase().includes("timeout") ||
        msg.toLowerCase().includes("tempo limite")
      ) {
        friendly =
          "Tempo limite excedido: o bot do cliente demorou a responder.";
      } else if (msg.includes("desconect") || msg.includes("disconnect")) {
        friendly = "Cliente offline: o bot perdeu a ligação em tempo real.";
      }

      notifications.update({
        id: `screenshot-req-${sessao.id}`,
        title: "Falha na Captura",
        message: friendly || "Erro ao obter captura de ecrã.",
        color: "danger",
        loading: false,
        autoClose: 4000,
      });
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!sessao) return;
      return deleteSessao(sessao.id);
    },
    onSuccess: () => {
      notifications.show({
        title: "Sessão eliminada",
        message: "O registo da sessão foi removido com sucesso.",
        color: "success",
      });
      setDeleteModalOpen(false);
      queryClient.invalidateQueries({ queryKey: sessaoKeys.all });
      navigate("/sessoes");
    },
    onError: (err: any) => {
      notifications.show({
        title: "Erro ao eliminar sessão",
        message: err?.message || "Ocorreu um erro ao eliminar a sessão.",
        color: "danger",
      });
    },
  });

  if (isLoading) {
    return (
      <Page title="Detalhes da Sessão">
        <Stack gap="md" p="md">
          <Group justify="space-between">
            <Skeleton height={32} width={180} />
            <Skeleton height={32} width={100} />
          </Group>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            <Skeleton height={200} />
            <Skeleton height={200} />
          </SimpleGrid>
          <Skeleton height={300} />
        </Stack>
      </Page>
    );
  }

  if (error || !sessao) {
    return (
      <Page title="Detalhes da Sessão">
        <Stack gap="md" p="md">
          <Alert
            color="danger"
            title="Sessão não encontrada"
            icon={<FontAwesomeIcon icon={faTriangleExclamation} />}
          >
            Não foi possível carregar os dados da sessão solicitada. O registo
            pode ter sido eliminado ou o identificador é inválido.
          </Alert>

          <Button
            component={Link}
            to="/sessoes"
            variant="outline"
            color="secondary"
            size="xs"
            leftSection={<FontAwesomeIcon icon={faArrowLeft} />}
            style={{ alignSelf: "flex-start" }}
          >
            ← Voltar às Sessões
          </Button>
        </Stack>
      </Page>
    );
  }

  const isAtiva = sessao.estado === "ativa";
  const userDisplayName = sessao.nome_utilizador || "Anónimo";
  const userInitials = userDisplayName.slice(0, 2).toUpperCase();
  const startDate = new Date(sessao.inicio_em);
  const formattedStart = !isNaN(startDate.getTime())
    ? `${startDate.toLocaleDateString("pt-PT")} às ${startDate.toLocaleTimeString("pt-PT")}`
    : sessao.inicio_em;
  const endDate = sessao.fim_em ? new Date(sessao.fim_em) : null;
  const formattedEnd =
    endDate && !isNaN(endDate.getTime())
      ? `${endDate.toLocaleDateString("pt-PT")} às ${endDate.toLocaleTimeString("pt-PT")}`
      : isAtiva
        ? "Em execução…"
        : "—";

  const goalAction = sessao.configuracao?.goalAction;
  const actionDescription =
    goalAction === "shutdown_pc"
      ? "Para o bot e desliga o PC"
      : goalAction === "lock_windows"
        ? "Para o bot e bloqueia o Windows"
        : "Para o bot e fecha o FiveM";

  const headerActions = (
    <Group gap="xs" wrap="wrap">
      <Button
        component={Link}
        to="/sessoes"
        variant="subtle"
        color="secondary"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faArrowLeft} />}
        data-testid="btn-back-sessoes"
      >
        ← Voltar às Sessões
      </Button>

      {/* Live Status Badge */}
      <Box data-testid="sessao-detail-status-badge">
        {getSessionStatusBadge(sessao)}
      </Box>

      {/* Refresh button */}
      <Button
        variant="default"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faRotate} spin={isFetching} />}
        onClick={() => refetch()}
        disabled={isFetching}
        data-testid="btn-refresh-sessao"
      >
        {isFetching ? "A atualizar…" : "Atualizar"}
      </Button>

      {/* Delete button */}
      <Button
        variant="outline"
        color="danger"
        size="xs"
        leftSection={<FontAwesomeIcon icon={faTrash} />}
        onClick={() => setDeleteModalOpen(true)}
        data-testid="btn-delete-sessao-detail"
      >
        Eliminar
      </Button>
    </Group>
  );

  return (
    <Page title={`Sessão: ${userDisplayName}`} actions={headerActions}>
      <Stack gap="lg" mt="xs">
        {/* Top Info Cards */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {/* Summary Card */}
          <Paper
            withBorder
            p="md"
            radius="sm"
            data-testid="session-summary-card"
          >
            <Stack gap="sm">
              <Group justify="space-between" align="center">
                <Title order={3} size="h5">
                  Sumário da Sessão
                </Title>
                <Badge variant="outline" color="secondary" size="xs">
                  ID: {sessao.id.slice(0, 8)}…
                </Badge>
              </Group>

              <Group gap="sm" wrap="nowrap" mt={4}>
                <Avatar color="brand" radius="sm" size="md">
                  {userInitials}
                </Avatar>
                <div style={{ minWidth: 0 }}>
                  <Text fw={600} size="sm">
                    {userDisplayName}
                  </Text>
                  {sessao.utilizador_id && (
                    <Text size="xs" c="dimmed" ff="monospace">
                      ID Utilizador: {sessao.utilizador_id}
                    </Text>
                  )}
                </div>
              </Group>

              <Grid gap="xs" mt="xs">
                <Grid.Col span={6}>
                  <Stack gap={2}>
                    <Group gap={6}>
                      <FontAwesomeIcon
                        icon={faServer}
                        style={{
                          fontSize: "12px",
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                      <Text size="xs" c="dimmed">
                        Servidor:
                      </Text>
                    </Group>
                    <Text size="sm" fw={500} ff="monospace">
                      {sessao.servidor || "Padrão"}
                    </Text>
                  </Stack>
                </Grid.Col>

                <Grid.Col span={6}>
                  <Stack gap={2}>
                    <Group gap={6}>
                      <FontAwesomeIcon
                        icon={faDesktop}
                        style={{
                          fontSize: "12px",
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                      <Text size="xs" c="dimmed">
                        Janela:
                      </Text>
                    </Group>
                    <Text size="sm" fw={500}>
                      {sessao.janela_processo || "FiveM"}
                    </Text>
                  </Stack>
                </Grid.Col>

                <Grid.Col span={12}>
                  <Stack gap={2}>
                    <Group gap={6}>
                      <FontAwesomeIcon
                        icon={faKey}
                        style={{
                          fontSize: "12px",
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                      <Text size="xs" c="dimmed">
                        HWID:
                      </Text>
                    </Group>
                    <Text
                      size="xs"
                      ff="monospace"
                      style={{ wordBreak: "break-all" }}
                    >
                      {sessao.hwid || "N/A"}
                    </Text>
                  </Stack>
                </Grid.Col>

                <Grid.Col span={6}>
                  <Stack gap={2}>
                    <Group gap={6}>
                      <FontAwesomeIcon
                        icon={faClock}
                        style={{
                          fontSize: "12px",
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                      <Text size="xs" c="dimmed">
                        Início:
                      </Text>
                    </Group>
                    <Text size="xs" fw={500}>
                      {formattedStart}
                    </Text>
                  </Stack>
                </Grid.Col>

                <Grid.Col span={6}>
                  <Stack gap={2}>
                    <Group gap={6}>
                      <FontAwesomeIcon
                        icon={faClock}
                        style={{
                          fontSize: "12px",
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                      <Text size="xs" c="dimmed">
                        Fim:
                      </Text>
                    </Group>
                    <Text size="xs" fw={500}>
                      {formattedEnd}
                    </Text>
                  </Stack>
                </Grid.Col>

                <Grid.Col span={12}>
                  <Group justify="space-between" align="center" mt={4}>
                    <Text size="xs" c="dimmed">
                      Duração Total:
                    </Text>
                    <Badge
                      variant="light"
                      color="secondary"
                      size="sm"
                      ff="monospace"
                    >
                      {formatSessionDuration(sessao.duracao_segundos)}
                    </Badge>
                  </Group>
                </Grid.Col>
              </Grid>
            </Stack>
          </Paper>

          {/* Metrics Card */}
          <Paper
            withBorder
            p="md"
            radius="sm"
            data-testid="session-metrics-card"
          >
            <Stack gap="sm" justify="space-between" h="100%">
              <div>
                <Group justify="space-between" align="center">
                  <Title order={3} size="h5">
                    Métricas & Configuração
                  </Title>
                  <Badge
                    color={
                      sessao.tem_erro
                        ? "danger"
                        : isAtiva
                          ? "brand"
                          : "secondary"
                    }
                    variant="light"
                    size="xs"
                  >
                    {isAtiva ? "Em Tempo Real" : "Finalizado"}
                  </Badge>
                </Group>

                <SimpleGrid cols={2} spacing="xs" mt="sm">
                  {/* Cócós Recolhidos Highlight */}
                  <Paper
                    withBorder
                    p="xs"
                    radius="sm"
                    bg="rgba(14, 116, 144, 0.12)"
                    data-testid="stat-cocos-recolhidos"
                  >
                    <Group gap={6} align="center">
                      <FontAwesomeIcon
                        icon={faBroom}
                        style={{ color: "var(--mantine-color-brand-4)" }}
                      />
                      <Text size="xs" c="dimmed" fw={600}>
                        Cócós Recolhidos
                      </Text>
                    </Group>
                    <Text size="xl" fw={700} c="brand" mt={4}>
                      {(sessao.acoes_recolhidas ?? 0).toLocaleString("pt-PT")}
                    </Text>
                  </Paper>

                  {/* Restantes Highlight */}
                  <Paper
                    withBorder
                    p="xs"
                    radius="sm"
                    data-testid="stat-cocos-restantes"
                  >
                    <Group gap={6} align="center">
                      <FontAwesomeIcon
                        icon={faBullseye}
                        style={{ color: "var(--mantine-color-dimmed)" }}
                      />
                      <Text size="xs" c="dimmed" fw={600}>
                        Restantes
                      </Text>
                    </Group>
                    <Text size="xl" fw={700} mt={4}>
                      {typeof sessao.acoes_restantes === "number"
                        ? sessao.acoes_restantes.toLocaleString("pt-PT")
                        : "—"}
                    </Text>
                  </Paper>
                </SimpleGrid>

                <Stack gap="xs" mt="md">
                  <Group justify="space-between" align="center">
                    <Text size="xs" c="dimmed">
                      Meta Configurada:
                    </Text>
                    <Badge
                      variant="outline"
                      color="secondary"
                      size="sm"
                      data-testid="badge-configured-goal"
                    >
                      {formatGoalText(sessao.configuracao)}
                    </Badge>
                  </Group>

                  <Group justify="space-between" align="center">
                    <Text size="xs" c="dimmed">
                      Ação Final:
                    </Text>
                    <Badge
                      variant="light"
                      color="secondary"
                      size="sm"
                      data-testid="badge-final-action"
                    >
                      {formatActionText(sessao.configuracao?.goalAction)}
                    </Badge>
                  </Group>

                  {sessao.configuracao?.emergencyKey && (
                    <Group justify="space-between" align="center">
                      <Text size="xs" c="dimmed">
                        Tecla de Emergência:
                      </Text>
                      <Badge
                        variant="dot"
                        color="warning"
                        size="sm"
                        ff="monospace"
                      >
                        {sessao.configuracao.emergencyKey}
                      </Badge>
                    </Group>
                  )}
                </Stack>
              </div>

              {/* Operational Controls Section */}
              {isAtiva && (
                <Paper
                  withBorder
                  p="xs"
                  radius="sm"
                  bg="rgba(0, 0, 0, 0.25)"
                  mt="sm"
                  data-testid="operational-controls-box"
                >
                  <Stack gap="xs">
                    <Text size="xs" fw={600} c="dimmed">
                      Controlos Operacionais (Remoto)
                    </Text>
                    <Group gap="xs" wrap="wrap">
                      <Button
                        size="xs"
                        variant="filled"
                        color="brand"
                        leftSection={<FontAwesomeIcon icon={faCamera} />}
                        loading={screenshotMutation.isPending}
                        onClick={() => screenshotMutation.mutate()}
                        data-testid="btn-print-realtime"
                      >
                        {screenshotMutation.isPending
                          ? "A capturar..."
                          : "Print em Tempo Real"}
                      </Button>

                      <Menu shadow="md" width={260} position="bottom-end">
                        <Menu.Target>
                          <Button
                            size="xs"
                            color="danger"
                            variant="filled"
                            leftSection={<FontAwesomeIcon icon={faStop} />}
                            rightSection={
                              <FontAwesomeIcon icon={faChevronDown} size="xs" />
                            }
                            loading={stopMutation.isPending}
                            data-testid="btn-parar-sessao"
                          >
                            {stopMutation.isPending
                              ? "A parar..."
                              : "Parar Sessão"}
                          </Button>
                        </Menu.Target>

                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<FontAwesomeIcon icon={faStop} />}
                            onClick={() => stopMutation.mutate(false)}
                            data-testid="menu-item-parar-agente"
                          >
                            <div>
                              <Text size="xs" fw={600}>
                                Parar Apenas Agente
                              </Text>
                              <Text size="xs" c="dimmed">
                                Termina o bot; mantém o jogo aberto
                              </Text>
                            </div>
                          </Menu.Item>
                          <Menu.Divider />
                          <Menu.Item
                            color="danger"
                            leftSection={<FontAwesomeIcon icon={faBolt} />}
                            onClick={() => stopMutation.mutate(true)}
                            data-testid="menu-item-parar-acao-final"
                          >
                            <div>
                              <Text size="xs" fw={600}>
                                Parar e Executar Ação Final
                              </Text>
                              <Text size="xs" c="dimmed">
                                {actionDescription}
                              </Text>
                            </div>
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Group>
                  </Stack>
                </Paper>
              )}
            </Stack>
          </Paper>
        </SimpleGrid>

        {/* Timeline Section */}
        <Stack gap="xs">
          <Group justify="space-between" align="baseline">
            <Title order={3} size="h5">
              Linha Temporal de Eventos
            </Title>
            <Text size="xs" c="dimmed">
              Total de eventos: {events.length}
            </Text>
          </Group>

          <SessionEventsTimeline
            events={events}
            sessionStartTime={sessao.inicio_em}
            loading={isLoading}
          />
        </Stack>
      </Stack>

      {/* Screenshot Modal */}
      <ScreenshotModal
        opened={screenshotModalOpen}
        onClose={() => setScreenshotModalOpen(false)}
        screenshotData={screenshotData}
        sessionId={sessao.id}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        opened={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Eliminar Sessão"
        size="sm"
        centered
        data-testid="modal-delete-sessao-detail"
      >
        <Stack gap="md">
          <Text size="sm">
            Tem a certeza que deseja eliminar o registo desta sessão (ID:{" "}
            <Text span fw={600}>
              {sessao.id}
            </Text>
            )? Esta ação removerá permanentemente o histórico e eventos
            associados.
          </Text>

          <Group justify="flex-end" gap="xs">
            <Button
              variant="subtle"
              color="secondary"
              size="xs"
              onClick={() => setDeleteModalOpen(false)}
              data-testid="btn-cancel-delete-detail"
            >
              Cancelar
            </Button>
            <Button
              color="danger"
              size="xs"
              loading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
              data-testid="btn-confirm-delete-detail"
            >
              Eliminar
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Page>
  );
}
