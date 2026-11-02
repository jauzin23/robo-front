import { useCallback } from "react";
import {
  Button,
  Group,
  Modal,
  type ModalProps,
  Stack,
  Text,
} from "@mantine/core";
import { useModals } from "@mantine/modals";
import { useBeforeUnload, useBlocker } from "react-router";

export interface FormModalProps extends Omit<ModalProps, "opened"> {
  dirty: boolean;
  pending?: boolean;
}

export function FormModal({
  dirty,
  pending = false,
  children,
  closeOnEscape = true,
  ...props
}: FormModalProps) {
  const shouldBlock = dirty || pending;
  const blocker = useBlocker(shouldBlock);
  const managed = useModals();

  useBeforeUnload(
    useCallback(
      (event) => {
        if (shouldBlock) {
          event.preventDefault();
          event.returnValue = "";
        }
      },
      [shouldBlock],
    ),
  );

  return (
    <>
      <Modal
        {...props}
        opened
        closeOnEscape={
          closeOnEscape &&
          !pending &&
          blocker.state !== "blocked" &&
          managed.modals.length === 0
        }
        closeOnClickOutside={props.closeOnClickOutside !== false && !pending}
        withCloseButton={props.withCloseButton !== false && !pending}
      >
        {children}
      </Modal>
      {blocker.state === "blocked" && (
        <Modal
          opened
          onClose={() => blocker.reset()}
          title={pending ? "Operação em curso" : "Descartar alterações?"}
          closeButtonProps={{ "aria-label": "Cancelar navegação" }}
        >
          <Stack>
            <Text size="sm">
              {pending
                ? "Aguarde a conclusão da operação em curso antes de sair."
                : "As alterações não foram guardadas. Se sair desta página perderá os dados não gravados."}
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => blocker.reset()}>
                Continuar a editar
              </Button>
              <Button
                color="warning"
                disabled={pending}
                onClick={() => blocker.proceed()}
              >
                Descartar e sair
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  );
}
