import { useEffect, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Code,
  Drawer,
  Group,
  Loader,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faCopy,
  faEye,
  faEyeSlash,
  faGamepad,
  faKey,
  faRotateRight,
  faSliders,
  faUnlock,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getLicenca,
  getLicencaSessoes,
  licencaKeys,
  regenerateKey,
  resetHwid,
  updateLicenca,
  type LicencaDetail,
  type UserSessao,
} from "../../api";
import { ConfirmModal } from "../../components/ConfirmModal";
import { copyToClipboard } from "../../utils/clipboard";
import { formatSessionDuration } from "../sessoes/SessoesTable";

export interface LicencaDrawerProps {
  licencaId: string | null;
  opened: boolean;
  onClose: () => void;
  onUpdated?: () => void;
}

export function LicencaDrawer({
  licencaId,
  opened,
  onClose,
  onUpdated,
}: LicencaDrawerProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<string | null>("overview");
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerateOpened, setConfirmRegenerateOpened] = useState(false);

  // Parâmetros form state
  const [editNome, setEditNome] = useState("");
  const [editDiscordId, setEditDiscordId] = useState("");
  const [editHwid, setEditHwid] = useState("");
  const [editBloqueado, setEditBloqueado] = useState(false);
  const [editRole, setEditRole] = useState("cliente");

  const {
    data: licenca,
    isLoading,
    isError,
    error,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: licencaKeys.detail(licencaId || ""),
    queryFn: () => getLicenca(licencaId!),
    enabled: Boolean(opened && licencaId),
  });

  const {
    data: sessoes,
    isLoading: isLoadingSessoes,
    refetch: refetchSessoes,
  } = useQuery({
    queryKey: licencaKeys.sessoes(licencaId || ""),
    queryFn: () => getLicencaSessoes(licencaId!),
    enabled: Boolean(opened && licencaId && activeTab === "sessoes"),
  });

  // Sync form state when licenca data loads or changes
  useEffect(() => {
    if (licenca) {
      setEditNome(licenca.nome_utilizador || "");
      setEditDiscordId(licenca.discord_id || "");
      setEditHwid(licenca.hwid || "");
      setEditBloqueado(Boolean(licenca.bloqueado));
      setEditRole(licenca.role === "admin" ? "admin" : "cliente");
      setShowKey(false);
      setCopied(false);
    }
  }, [licenca]);

  // Reset HWID mutation
  const resetHwidMutation = useMutation({
    mutationFn: () => resetHwid(licencaId!),
    onSuccess: () => {
      notifications.show({
        title: "HWID Libertado",
        message: "O identificador de hardware foi desvinculado com sucesso.",
        color: "success",
      });
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
      onUpdated?.();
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

  // Regenerate Key mutation
  const regenerateKeyMutation = useMutation({
    mutationFn: () => regenerateKey(licencaId!),
    onSuccess: (res) => {
      if (res.dm_enviada) {
        notifications.show({
          title: "Chave Regenerada",
          message: `Nova chave gerada e enviada por DM no Discord (${res.chave}).`,
          color: "success",
        });
      } else {
        notifications.show({
          title: "Chave Regenerada",
          message: `Nova chave: ${res.chave}. O HWID foi desvinculado.`,
          color: "success",
        });
      }
      setConfirmRegenerateOpened(false);
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
      onUpdated?.();
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao regenerar chave.";
      notifications.show({
        title: "Erro",
        message: msg,
        color: "danger",
      });
    },
  });

  // Update Parâmetros mutation
  const updateMutation = useMutation({
    mutationFn: (data: {
      nome_utilizador: string;
      discord_id: string | null;
      hwid: string | null;
      bloqueado: boolean;
      role: string;
    }) => updateLicenca(licencaId!, data),
    onSuccess: () => {
      notifications.show({
        title: "Parâmetros Guardados",
        message: "As informações da licença foram atualizadas.",
        color: "success",
      });
      queryClient.invalidateQueries({ queryKey: licencaKeys.all });
      onUpdated?.();
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Erro ao atualizar parâmetros.";
      notifications.show({
        title: "Erro",
        message: msg,
        color: "danger",
      });
    },
  });

  async function handleCopyKey() {
    if (!licenca?.chave) return;
    const ok = await copyToClipboard(licenca.chave);
    if (ok) {
      setCopied(true);
      notifications.show({
        title: "Chave Copiada",
        message:
          "A chave criptográfica foi copiada para a área de transferência.",
        color: "success",
      });
      setTimeout(() => setCopied(false), 2500);
    }
  }

  function handleSaveParameters(e: React.FormEvent) {
    e.preventDefault();
    if (!editNome.trim()) {
      notifications.show({
        title: "Campo obrigatório",
        message: "O nome de utilizador não pode ficar vazio.",
        color: "danger",
      });
      return;
    }

    updateMutation.mutate({
      nome_utilizador: editNome.trim(),
      discord_id: editDiscordId.trim() || null,
      hwid: editHwid.trim() || null,
      bloqueado: editBloqueado,
      role: editRole,
    });
  }

  function renderStatusBadge(item: LicencaDetail) {
    if (item.bloqueado) {
      return <Badge color="danger">Bloqueado</Badge>;
    }
    if (item.status === "expirada") {
      return <Badge color="danger">Expirada</Badge>;
    }
    if (item.status === "vitalicio" || item.chave_tipo === "vitalicio") {
      return <Badge color="brand">Vitalício</Badge>;
    }
    return <Badge color="success">Ativa</Badge>;
  }

  return (
    <>
      <Drawer
        opened={opened}
        onClose={onClose}
        position="right"
        size="lg"
        data-testid="drawer-licenca"
        title={
          licenca ? (
            <Group gap="sm" align="center">
              <Text fw={700} size="md">
                {licenca.nome_utilizador}
              </Text>
              <Code>{licenca.id}</Code>
              {renderStatusBadge(licenca)}
            </Group>
          ) : (
            <Text fw={700}>Detalhes da Licença</Text>
          )
        }
      >
        {isLoading ? (
          <Group justify="center" py="xl">
            <Loader size="md" />
            <Text size="sm" c="dimmed">
              A carregar detalhes da licença…
            </Text>
          </Group>
        ) : isError || !licenca ? (
          <Stack align="center" py="xl">
            <Text c="danger">
              {error instanceof Error
                ? error.message
                : "Licença não encontrada."}
            </Text>
            <Button variant="light" size="xs" onClick={() => refetchDetail()}>
              Tentar novamente
            </Button>
          </Stack>
        ) : (
          <Tabs value={activeTab} onChange={setActiveTab} mt="xs">
            <Tabs.List mb="md">
              <Tabs.Tab
                value="overview"
                leftSection={<FontAwesomeIcon icon={faKey} />}
              >
                Overview
              </Tabs.Tab>
              <Tabs.Tab
                value="sessoes"
                leftSection={<FontAwesomeIcon icon={faGamepad} />}
              >
                Sessões
              </Tabs.Tab>
              <Tabs.Tab
                value="parametros"
                leftSection={<FontAwesomeIcon icon={faSliders} />}
              >
                Parâmetros
              </Tabs.Tab>
            </Tabs.List>

            {/* TAB: OVERVIEW */}
            <Tabs.Panel value="overview">
              <Stack gap="md">
                {/* Stats Cards */}
                <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                  <Paper withBorder p="xs" radius="sm">
                    <Text size="xs" c="dimmed">
                      Total Sessões
                    </Text>
                    <Text fw={700} size="lg">
                      {licenca.stats?.total_sessoes ?? 0}
                    </Text>
                  </Paper>
                  <Paper withBorder p="xs" radius="sm">
                    <Text size="xs" c="dimmed">
                      Sessões Ativas
                    </Text>
                    <Text
                      fw={700}
                      size="lg"
                      c={
                        (licenca.stats?.sessoes_ativas ?? 0) > 0
                          ? "success"
                          : undefined
                      }
                    >
                      {licenca.stats?.sessoes_ativas ?? 0}
                    </Text>
                  </Paper>
                  <Paper withBorder p="xs" radius="sm">
                    <Text size="xs" c="dimmed">
                      Tempo Total
                    </Text>
                    <Text fw={700} size="sm">
                      {formatSessionDuration(
                        licenca.stats?.tempo_total_segundos ?? 0,
                      )}
                    </Text>
                  </Paper>
                  <Paper withBorder p="xs" radius="sm">
                    <Text size="xs" c="dimmed">
                      Última Sessão
                    </Text>
                    <Text size="xs" fw={500}>
                      {licenca.stats?.ultima_sessao_em
                        ? new Date(
                            licenca.stats.ultima_sessao_em,
                          ).toLocaleDateString("pt-PT")
                        : "Nunca"}
                    </Text>
                  </Paper>
                </SimpleGrid>

                {/* Key Section */}
                <Card withBorder radius="sm" p="sm">
                  <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="xs">
                    Chave Criptográfica
                  </Text>
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Code
                      block={false}
                      style={{
                        wordBreak: "break-all",
                        fontSize: "13px",
                        flex: 1,
                      }}
                    >
                      {showKey
                        ? licenca.chave
                        : licenca.chave.replace(/[a-zA-Z0-9]/g, "•")}
                    </Code>
                    <Group gap={4} wrap="nowrap">
                      <Tooltip label={showKey ? "Ocultar" : "Mostrar"}>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          aria-label={
                            showKey ? "Ocultar Chave" : "Mostrar Chave"
                          }
                          onClick={() => setShowKey(!showKey)}
                          data-testid="btn-toggle-key"
                        >
                          <FontAwesomeIcon
                            icon={showKey ? faEyeSlash : faEye}
                          />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={copied ? "Copiado!" : "Copiar Chave"}>
                        <ActionIcon
                          variant="subtle"
                          color={copied ? "success" : "gray"}
                          aria-label="Copiar Chave"
                          onClick={handleCopyKey}
                          data-testid="btn-copy-key"
                        >
                          <FontAwesomeIcon icon={copied ? faCheck : faCopy} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Group>

                  <Group justify="flex-end" mt="sm">
                    <Button
                      size="xs"
                      variant="light"
                      color="warning"
                      leftSection={<FontAwesomeIcon icon={faRotateRight} />}
                      onClick={() => setConfirmRegenerateOpened(true)}
                      data-testid="btn-regenerate-key"
                    >
                      Regenerar Chave Criptográfica
                    </Button>
                  </Group>
                </Card>

                {/* HWID Section */}
                <Card withBorder radius="sm" p="sm">
                  <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="xs">
                    Hardware ID (HWID)
                  </Text>
                  <Group justify="space-between" wrap="wrap" gap="xs">
                    {licenca.hwid ? (
                      <Group gap="xs">
                        <Badge color="info">Vinculado</Badge>
                        <Code>{licenca.hwid}</Code>
                      </Group>
                    ) : (
                      <Badge color="secondary">Livre (Nenhum HWID)</Badge>
                    )}

                    {licenca.hwid && (
                      <Button
                        size="xs"
                        variant="light"
                        color="brand"
                        leftSection={<FontAwesomeIcon icon={faUnlock} />}
                        onClick={() => resetHwidMutation.mutate()}
                        loading={resetHwidMutation.isPending}
                        data-testid="btn-reset-hwid"
                      >
                        Reset HWID
                      </Button>
                    )}
                  </Group>
                </Card>

                {/* General Information Card */}
                <Card withBorder radius="sm" p="sm">
                  <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb="xs">
                    Informações Gerais
                  </Text>
                  <SimpleGrid cols={2} spacing="xs">
                    <div>
                      <Text size="xs" c="dimmed">
                        Plano
                      </Text>
                      <Text size="sm" fw={600} tt="capitalize">
                        {licenca.chave_tipo}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">
                        Validade
                      </Text>
                      <Text size="sm" fw={600}>
                        {licenca.expira_em
                          ? new Date(licenca.expira_em).toLocaleDateString(
                              "pt-PT",
                            )
                          : "Vitalício (Sem expiração)"}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">
                        Criado Em
                      </Text>
                      <Text size="sm">
                        {new Date(licenca.criado_em).toLocaleDateString(
                          "pt-PT",
                        )}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">
                        Discord ID
                      </Text>
                      <Text size="sm">
                        {licenca.discord_id || "Não configurado"}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">
                        Permissão (Role)
                      </Text>
                      <Text size="sm" tt="capitalize">
                        {licenca.role || "user"}
                      </Text>
                    </div>
                  </SimpleGrid>
                </Card>
              </Stack>
            </Tabs.Panel>

            {/* TAB: SESSÕES */}
            <Tabs.Panel value="sessoes">
              <Stack gap="md">
                <Group justify="space-between">
                  <Text size="sm" c="dimmed">
                    Histórico de sessões executadas por esta licença.
                  </Text>
                  <Button
                    size="xs"
                    variant="subtle"
                    leftSection={<FontAwesomeIcon icon={faRotateRight} />}
                    onClick={() => refetchSessoes()}
                    loading={isLoadingSessoes}
                  >
                    Atualizar
                  </Button>
                </Group>

                {isLoadingSessoes ? (
                  <Group justify="center" py="xl">
                    <Loader size="sm" />
                    <Text size="sm" c="dimmed">
                      A carregar sessões…
                    </Text>
                  </Group>
                ) : !sessoes || sessoes.length === 0 ? (
                  <Paper withBorder p="xl" radius="sm" ta="center">
                    <Text c="dimmed" size="sm">
                      Nenhuma sessão registada para este utilizador.
                    </Text>
                  </Paper>
                ) : (
                  <Table striped highlightOnHover withTableBorder>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Início</Table.Th>
                        <Table.Th>Servidor</Table.Th>
                        <Table.Th>Processo</Table.Th>
                        <Table.Th>Duração</Table.Th>
                        <Table.Th>Estado</Table.Th>
                        <Table.Th>Ações</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {sessoes.map((s: UserSessao) => (
                        <Table.Tr key={s.id}>
                          <Table.Td>
                            <Text size="xs">
                              {new Date(s.inicio_em).toLocaleDateString(
                                "pt-PT",
                              )}{" "}
                              {new Date(s.inicio_em).toLocaleTimeString(
                                "pt-PT",
                                {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs">{s.servidor || "—"}</Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs">{s.janela_processo || "—"}</Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs">
                              {formatSessionDuration(s.duracao_segundos)}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Badge
                              size="xs"
                              color={
                                s.estado === "ativa" ? "success" : "secondary"
                              }
                            >
                              {s.estado}
                            </Badge>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs">{s.acoes_recolhidas ?? "—"}</Text>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                )}
              </Stack>
            </Tabs.Panel>

            {/* TAB: PARÂMETROS */}
            <Tabs.Panel value="parametros">
              <form onSubmit={handleSaveParameters}>
                <Stack gap="md">
                  <TextInput
                    label="Nome de Utilizador"
                    required
                    value={editNome}
                    onChange={(e) => setEditNome(e.currentTarget.value)}
                    disabled={updateMutation.isPending}
                    data-testid="input-edit-nome"
                  />

                  <TextInput
                    label="Discord ID"
                    placeholder="ex: 123456789012345678"
                    value={editDiscordId}
                    onChange={(e) => setEditDiscordId(e.currentTarget.value)}
                    disabled={updateMutation.isPending}
                    data-testid="input-edit-discord"
                  />

                  <TextInput
                    label="Hardware ID (HWID)"
                    placeholder="Deixe em branco para desvincular"
                    value={editHwid}
                    onChange={(e) => setEditHwid(e.currentTarget.value)}
                    description="Permite definir manualmente ou limpar o HWID associado."
                    disabled={updateMutation.isPending}
                    data-testid="input-edit-hwid"
                  />

                  <Select
                    label="Permissão (Role)"
                    data={[
                      { value: "cliente", label: "Cliente" },
                      { value: "admin", label: "Administrador" },
                    ]}
                    value={editRole}
                    onChange={(val) => setEditRole(val || "cliente")}
                    disabled={updateMutation.isPending}
                    allowDeselect={false}
                    data-testid="select-edit-role"
                  />

                  <Switch
                    label="Bloquear acesso desta licença"
                    description="Quando ativado, o utilizador é impedido de iniciar novas sessões."
                    checked={editBloqueado}
                    onChange={(e) => setEditBloqueado(e.currentTarget.checked)}
                    color="danger"
                    disabled={updateMutation.isPending}
                    data-testid="switch-edit-bloqueado"
                  />

                  <Group justify="flex-end" mt="md">
                    <Button
                      type="submit"
                      loading={updateMutation.isPending}
                      color="brand"
                      data-testid="btn-save-parametros"
                    >
                      Guardar Parâmetros
                    </Button>
                  </Group>
                </Stack>
              </form>
            </Tabs.Panel>
          </Tabs>
        )}
      </Drawer>

      {/* Confirm Regenerate Key Modal */}
      <ConfirmModal
        opened={confirmRegenerateOpened}
        onClose={() => setConfirmRegenerateOpened(false)}
        title="Regenerar Chave Criptográfica?"
        description="Atenção: A chave atual deixará de funcionar imediatamente. O HWID vinculado será removido e o utilizador terá de inserir a nova chave para continuar a aceder ao sistema."
        confirmLabel="Regenerar Chave"
        variant="warning"
        loading={regenerateKeyMutation.isPending}
        onConfirm={() => regenerateKeyMutation.mutate()}
      />
    </>
  );
}
