import { useState } from "react";
import {
  ActionIcon,
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpFromBracket,
  faCheck,
  faCopy,
  faDownload,
  faPen,
  faServer,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  downloadModel,
  resolveImageUrl,
  servidorKeys,
  updateServidor,
  type Modelo,
  type Servidor,
} from "../../api";
import { copyToClipboard } from "../../utils/clipboard";
import { formatBytes } from "./utils";

export interface ServidorCardProps {
  servidor: Servidor;
  onUploadModel: (servidor: Servidor) => void;
  onEditServidor: (servidor: Servidor) => void;
  onDeleteServidor: (servidor: Servidor) => void;
  onDeleteModel: (servidor: Servidor, modelo: Modelo) => void;
  onToggleAtivo?: (servidor: Servidor, novoAtivo: boolean) => void;
}

export function ServidorCard({
  servidor,
  onUploadModel,
  onEditServidor,
  onDeleteServidor,
  onDeleteModel,
  onToggleAtivo,
}: ServidorCardProps) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  const handleCopyId = async () => {
    const success = await copyToClipboard(servidor.id);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleToggle = async (checked: boolean) => {
    if (onToggleAtivo) {
      onToggleAtivo(servidor, checked);
      return;
    }
    try {
      setToggling(true);
      await updateServidor(servidor.id, { ativo: checked });
      notifications.show({
        title: checked ? "Servidor Ativado" : "Servidor Desativado",
        message: `O servidor "${servidor.name}" está agora ${checked ? "ativo" : "inativo"}.`,
        color: checked ? "success" : "secondary",
      });
      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro ao atualizar estado do servidor.";
      notifications.show({
        title: "Erro ao Atualizar",
        message: msg,
        color: "danger",
      });
    } finally {
      setToggling(false);
    }
  };

  const handleDownload = async (modelo: Modelo) => {
    try {
      setDownloadingId(modelo.id);
      notifications.show({
        title: "Download Iniciado",
        message: `A descarregar modelo v${modelo.version}...`,
        color: "info",
      });
      const fallback = `${servidor.id}-v${modelo.version}.pt`;
      await downloadModel(servidor.id, modelo.id, modelo.filename || fallback);
      notifications.show({
        title: "Download Concluído",
        message: `Modelo v${modelo.version} descarregado com sucesso.`,
        color: "success",
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro ao descarregar modelo neural.";
      notifications.show({
        title: "Erro no Download",
        message: msg,
        color: "danger",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const resolvedLogo = resolveImageUrl(servidor.logo_url);
  const modelos = servidor.modelos || [];

  return (
    <Card
      withBorder
      shadow="xs"
      radius="sm"
      p="md"
      data-testid={`servidor-card-${servidor.id}`}
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <Stack gap="sm">
        {/* Cabeçalho do Card: Logo, Nome, Slug e Toggle Ativo */}
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
            <Avatar
              src={resolvedLogo}
              alt={servidor.name}
              radius="sm"
              size="lg"
              color="brand"
              data-testid="servidor-avatar"
            >
              <FontAwesomeIcon icon={faServer} />
            </Avatar>

            <div style={{ minWidth: 0, flex: 1 }}>
              <Text
                fw={700}
                size="md"
                truncate
                title={servidor.name}
                data-testid="servidor-name"
              >
                {servidor.name}
              </Text>

              <Group gap={6} align="center" mt={2}>
                <Badge
                  variant="subtle"
                  size="xs"
                  color="secondary"
                  style={{ textTransform: "none" }}
                  data-testid="servidor-slug-badge"
                >
                  {servidor.id}
                </Badge>
                <Tooltip
                  label={copied ? "Copiado!" : "Copiar ID"}
                  withArrow
                  position="top"
                >
                  <ActionIcon
                    variant="subtle"
                    color={copied ? "success" : "secondary"}
                    size="xs"
                    onClick={handleCopyId}
                    aria-label="Copiar ID do servidor"
                    data-testid="btn-copy-servidor-id"
                  >
                    <FontAwesomeIcon icon={copied ? faCheck : faCopy} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </div>
          </Group>

          <Group gap="xs" align="center" wrap="nowrap">
            <Badge
              color={servidor.ativo ? "success" : "secondary"}
              variant="light"
              size="sm"
              data-testid="servidor-status-badge"
            >
              {servidor.ativo ? "Ativo" : "Inativo"}
            </Badge>

            <Switch
              size="sm"
              color="success"
              checked={servidor.ativo}
              onChange={(e) => handleToggle(e.currentTarget.checked)}
              disabled={toggling}
              aria-label={`Alternar estado ativo de ${servidor.name}`}
              data-testid="switch-toggle-ativo"
            />
          </Group>
        </Group>

        {/* Barra de Ações Rápidas do Servidor */}
        <Group justify="space-between" align="center" mt="xs">
          <Button
            variant="light"
            color="brand"
            size="xs"
            leftSection={<FontAwesomeIcon icon={faArrowUpFromBracket} />}
            onClick={() => onUploadModel(servidor)}
            data-testid="btn-card-upload-model"
          >
            Upload Modelo
          </Button>

          <Group gap={6}>
            <Tooltip label="Editar Servidor" withArrow>
              <ActionIcon
                variant="default"
                size="sm"
                onClick={() => onEditServidor(servidor)}
                aria-label={`Editar servidor ${servidor.name}`}
                data-testid="btn-card-edit-servidor"
              >
                <FontAwesomeIcon icon={faPen} />
              </ActionIcon>
            </Tooltip>

            <Tooltip label="Apagar Servidor" withArrow>
              <ActionIcon
                variant="subtle"
                color="danger"
                size="sm"
                onClick={() => onDeleteServidor(servidor)}
                aria-label={`Apagar servidor ${servidor.name}`}
                data-testid="btn-card-delete-servidor"
              >
                <FontAwesomeIcon icon={faTrash} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>

        <Divider my={4} />

        {/* Secção de Modelos YOLO */}
        <div>
          <Group justify="space-between" align="center" mb={6}>
            <Text size="xs" fw={600} c="dimmed">
              MODELOS YOLO
            </Text>
            <Badge size="xs" variant="outline" color="brand">
              {modelos.length} {modelos.length === 1 ? "versão" : "versões"}
            </Badge>
          </Group>

          {modelos.length === 0 ? (
            <Paper withBorder p="xs" radius="sm" ta="center">
              <Text size="xs" c="dimmed" data-testid="empty-modelos-msg">
                Nenhum modelo associado. Clique em &quot;Upload Modelo&quot;
                para enviar.
              </Text>
            </Paper>
          ) : (
            <Stack gap={6} data-testid="modelos-list">
              {modelos.map((modelo) => {
                const isDownloading = downloadingId === modelo.id;

                return (
                  <Paper
                    key={modelo.id}
                    withBorder
                    p="xs"
                    radius="sm"
                    data-testid={`modelo-item-${modelo.id}`}
                  >
                    <Group justify="space-between" align="center" wrap="nowrap">
                      <Group
                        gap="xs"
                        wrap="nowrap"
                        style={{ minWidth: 0, flex: 1 }}
                      >
                        <Badge
                          color={modelo.is_latest ? "brand" : "secondary"}
                          variant={modelo.is_latest ? "filled" : "light"}
                          size="sm"
                          data-testid={`modelo-version-badge-${modelo.id}`}
                        >
                          v{modelo.version}
                          {modelo.is_latest && " (Atual)"}
                        </Badge>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <Text size="xs" truncate title={modelo.filename}>
                            {modelo.filename}
                          </Text>
                          <Group gap="xs">
                            <Text size="xs" c="dimmed">
                              {formatBytes(modelo.size_bytes)}
                            </Text>
                            {modelo.criado_em && (
                              <Text size="xs" c="dimmed">
                                •{" "}
                                {new Date(modelo.criado_em).toLocaleDateString(
                                  "pt-PT",
                                )}
                              </Text>
                            )}
                          </Group>
                        </div>
                      </Group>

                      <Group gap={4} wrap="nowrap">
                        <Tooltip label="Descarregar modelo" withArrow>
                          <ActionIcon
                            variant="subtle"
                            color="brand"
                            size="sm"
                            loading={isDownloading}
                            onClick={() => handleDownload(modelo)}
                            aria-label={`Descarregar modelo v${modelo.version}`}
                            data-testid={`btn-download-model-${modelo.id}`}
                          >
                            <FontAwesomeIcon icon={faDownload} />
                          </ActionIcon>
                        </Tooltip>

                        <Tooltip label="Apagar versão" withArrow>
                          <ActionIcon
                            variant="subtle"
                            color="danger"
                            size="sm"
                            onClick={() => onDeleteModel(servidor, modelo)}
                            aria-label={`Apagar versão v${modelo.version}`}
                            data-testid={`btn-delete-model-${modelo.id}`}
                          >
                            <FontAwesomeIcon icon={faTrash} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    </Group>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </div>
      </Stack>
    </Card>
  );
}
