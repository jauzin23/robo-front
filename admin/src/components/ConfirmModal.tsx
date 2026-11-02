import type { ReactNode } from "react";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";

export interface ConfirmModalProps {
  opened: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning";
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmModal({
  opened,
  onClose,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "danger",
  loading = false,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <Modal
      opened={opened}
      onClose={loading ? () => {} : onClose}
      title={title}
      centered
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
      data-testid="modal-confirm"
    >
      <Stack gap="md">
        {typeof description === "string" ? (
          <Text size="sm">{description}</Text>
        ) : (
          description
        )}

        <Group justify="flex-end" gap="sm" mt="xs">
          <Button
            variant="default"
            onClick={onClose}
            disabled={loading}
            data-testid="btn-cancel"
          >
            {cancelLabel}
          </Button>
          <Button
            color={variant === "warning" ? "warning" : "danger"}
            onClick={onConfirm}
            loading={loading}
            data-testid="btn-confirm"
          >
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
