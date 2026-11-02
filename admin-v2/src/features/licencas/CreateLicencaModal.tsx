import { useState, type FormEvent } from "react";
import { Button, Group, Modal, Select, Stack, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { createLicenca } from "../../api";

export interface CreateLicencaModalProps {
  opened: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

const PLAN_OPTIONS = [
  { value: "vitalicio", label: "Vitalício (Sem Expiração)" },
  { value: "um_mes", label: "1 Mês (30 dias)" },
  { value: "uma_semana", label: "1 Semana (7 dias)" },
];

export function CreateLicencaModal({
  opened,
  onClose,
  onCreated,
}: CreateLicencaModalProps) {
  const [nomeUtilizador, setNomeUtilizador] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [tipo, setTipo] = useState<string>("vitalicio");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setNomeUtilizador("");
    setDiscordId("");
    setTipo("vitalicio");
    setError(null);
    setLoading(false);
  }

  function handleClose() {
    if (loading) return;
    resetForm();
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedNome = nomeUtilizador.trim();
    if (!trimmedNome) {
      setError("O nome de utilizador é obrigatório");
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const trimmedDiscord = discordId.trim() || undefined;
      const res = await createLicenca({
        nome_utilizador: trimmedNome,
        discord_id: trimmedDiscord,
        tipo,
      });

      if (trimmedDiscord && res.dm_enviada) {
        notifications.show({
          title: "Licença Criada",
          message: `Chave enviada por DM no Discord (${res.chave}).`,
          color: "success",
        });
      } else if (trimmedDiscord && !res.dm_enviada) {
        notifications.show({
          title: "Licença Criada",
          message: `Chave: ${res.chave}. Não foi possível enviar DM no Discord (DMs bloqueadas ou ausente).`,
          color: "warning",
        });
      } else {
        notifications.show({
          title: "Licença Criada",
          message: `Chave gerada com sucesso: ${res.chave}`,
          color: "success",
        });
      }

      resetForm();
      onCreated?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao criar licença.";
      setError(msg);
      notifications.show({
        title: "Erro ao criar licença",
        message: msg,
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="Nova Licença"
      centered
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
      data-testid="modal-create-licenca"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="form-create-licenca"
      >
        <Stack gap="md">
          <TextInput
            label="Nome de Utilizador"
            placeholder="ex: João Silva"
            required
            value={nomeUtilizador}
            onChange={(e) => {
              setNomeUtilizador(e.currentTarget.value);
              if (error) setError(null);
            }}
            error={error}
            disabled={loading}
            autoFocus
            data-testid="input-nome-utilizador"
          />

          <TextInput
            label="Discord ID"
            placeholder="ex: 382910482910482910"
            description="Opcional. Se fornecido, a chave é enviada diretamente por mensagem privada."
            value={discordId}
            onChange={(e) => setDiscordId(e.currentTarget.value)}
            disabled={loading}
            data-testid="input-discord-id"
          />

          <Select
            label="Plano"
            data={PLAN_OPTIONS}
            value={tipo}
            onChange={(val) => setTipo(val || "vitalicio")}
            disabled={loading}
            allowDeselect={false}
            data-testid="select-tipo-licenca"
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button
              variant="default"
              onClick={handleClose}
              disabled={loading}
              data-testid="btn-cancel-create"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={loading}
              color="brand"
              data-testid="btn-submit-create-licenca"
            >
              Criar Licença
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
