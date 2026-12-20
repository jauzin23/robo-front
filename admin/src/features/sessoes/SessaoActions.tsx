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
  faChevronDown,
  faStop,
  faTimeline,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { deleteSessao, pararSessao, sessaoKeys, type Sessao } from "../../api";
import { ScreenshotButton } from "./ScreenshotButton";
import type { ScreenshotData } from "./ScreenshotModal";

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
            <ScreenshotButton
              key={sessao.id}
              sessao={sessao}
              onSuccess={onScreenshotSuccess}
            />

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
    </>
  );
}
