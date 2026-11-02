import { useState } from "react";
import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Text,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBolt,
  faCamera,
  faChevronDown,
  faStop,
  faTimeline,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import {
  deleteSessao,
  pararSessao,
  screenshotSessao,
  sessaoKeys,
  type Sessao,
} from "../../api";
import { ScreenshotModal, type ScreenshotData } from "./ScreenshotModal";

export interface SessaoActionsProps {
  sessao: Sessao;
  onScreenshotSuccess?: (data: ScreenshotData, sessao: Sessao) => void;
  onSessionUpdated?: () => void;
}

export function SessaoActions({
  sessao,
  onScreenshotSuccess,
  onSessionUpdated,
}: SessaoActionsProps) {
  const queryClient = useQueryClient();
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [screenshotData, setScreenshotData] = useState<ScreenshotData | null>(
    null,
  );

  const stopMutation = useMutation({
    mutationFn: async (executeAction: boolean) => {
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
      onSessionUpdated?.();
    },
    onError: (err: any) => {
      notifications.show({
        title: "Erro ao parar sessão",
        message: err?.message || "Falha ao enviar comando de paragem.",
        color: "danger",
      });
    },
  });

  const screenshotMutation = useMutation({
    mutationFn: async () => {
      notifications.show({
        id: `screenshot-req-${sessao.id}`,
        title: "A capturar ecrã...",
        message: "A solicitar imagem ao bot do utilizador.",
        loading: true,
        autoClose: false,
      });
      return screenshotSessao(sessao.id);
    },
    onSuccess: (res) => {
      notifications.update({
        id: `screenshot-req-${sessao.id}`,
        title: "Captura Obtida",
        message: `Imagem capturada com sucesso em ${res.duration_ms ?? 0}ms!`,
        color: "success",
        loading: false,
        autoClose: 3000,
      });

      const data: ScreenshotData = {
        screenshot_b64: res.screenshot_b64,
        width: res.width,
        height: res.height,
        duration_ms: res.duration_ms,
        timestamp: new Date().toISOString(),
        windowTitle: sessao.janela_processo || "FiveM",
      };

      setScreenshotData(data);
      setScreenshotModalOpen(true);
      onScreenshotSuccess?.(data, sessao);
    },
    onError: (err: any) => {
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

  const deleteMutation = useMutation({
    mutationFn: async () => {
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
      onSessionUpdated?.();
    },
    onError: (err: any) => {
      notifications.show({
        title: "Erro ao eliminar sessão",
        message: err?.message || "Ocorreu um erro ao eliminar o registo.",
        color: "danger",
      });
    },
  });

  const isAtiva = sessao.estado === "ativa";

  const goalAction = sessao.configuracao?.goalAction;
  const actionDescription =
    goalAction === "shutdown_pc"
      ? "Para o bot e desliga o PC"
      : goalAction === "lock_windows"
        ? "Para o bot e bloqueia o Windows"
        : "Para o bot e fecha o FiveM";

  return (
    <>
      <Group gap="xs" wrap="nowrap" justify="flex-end">
        {isAtiva && (
          <>
            <Button
              size="xs"
              variant="outline"
              color="brand"
              leftSection={<FontAwesomeIcon icon={faCamera} />}
              loading={screenshotMutation.isPending}
              onClick={() => screenshotMutation.mutate()}
              title="Tirar print da tela do utilizador em tempo real"
              data-testid={`btn-print-${sessao.id}`}
            >
              {screenshotMutation.isPending ? "A capturar..." : "Print"}
            </Button>

            <Menu shadow="md" width={240} position="bottom-end">
              <Menu.Target>
                <Button
                  size="xs"
                  color="danger"
                  variant="light"
                  leftSection={<FontAwesomeIcon icon={faStop} />}
                  rightSection={
                    <FontAwesomeIcon icon={faChevronDown} size="xs" />
                  }
                  loading={stopMutation.isPending}
                  title="Parar sessão remotamente"
                  data-testid={`btn-stop-${sessao.id}`}
                >
                  {stopMutation.isPending ? "A parar..." : "Parar"}
                </Button>
              </Menu.Target>

              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<FontAwesomeIcon icon={faStop} />}
                  onClick={() => stopMutation.mutate(false)}
                  data-testid={`menu-item-stop-agent-${sessao.id}`}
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
                  data-testid={`menu-item-stop-action-${sessao.id}`}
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
          </>
        )}

        <Button
          component={Link}
          to={`/sessoes/${sessao.id}`}
          size="xs"
          variant="outline"
          color="secondary"
          leftSection={<FontAwesomeIcon icon={faTimeline} />}
          data-testid={`btn-timeline-${sessao.id}`}
        >
          Timeline
        </Button>

        <ActionIcon
          size="sm"
          color="danger"
          variant="subtle"
          onClick={() => setDeleteModalOpen(true)}
          title="Apagar sessão"
          aria-label={`Apagar sessão ${sessao.id}`}
          data-testid={`btn-delete-${sessao.id}`}
        >
          <FontAwesomeIcon icon={faTrash} />
        </ActionIcon>
      </Group>

      {/* Confirmation Modal for Session Deletion */}
      <Modal
        opened={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Eliminar Sessão"
        size="sm"
        centered
        data-testid={`modal-delete-${sessao.id}`}
      >
        <Stack gap="md">
          <Text size="sm">
            Tem a certeza que deseja eliminar o registo desta sessão (ID:{" "}
            <Text span fw={600} style={{ wordBreak: "break-all" }}>
              {sessao.id}
            </Text>
            )? Esta ação não pode ser desfeita.
          </Text>

          <Group justify="flex-end" gap="xs">
            <Button
              variant="subtle"
              color="secondary"
              size="xs"
              onClick={() => setDeleteModalOpen(false)}
              data-testid={`btn-cancel-delete-${sessao.id}`}
            >
              Cancelar
            </Button>
            <Button
              color="danger"
              size="xs"
              loading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
              data-testid={`btn-confirm-delete-${sessao.id}`}
            >
              Eliminar
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Screenshot Modal */}
      <ScreenshotModal
        opened={screenshotModalOpen}
        onClose={() => setScreenshotModalOpen(false)}
        screenshotData={screenshotData}
        sessionId={sessao.id}
      />
    </>
  );
}
