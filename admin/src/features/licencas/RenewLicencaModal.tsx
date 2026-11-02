import { useEffect, useState, type FormEvent } from "react";
import {
  Button,
  Checkbox,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { renewLicenca, type Licenca, type RenewLicencaData } from "../../api";

export interface RenewLicencaModalProps {
  licenca: Licenca | null;
  opened: boolean;
  onClose: () => void;
  onRenewed?: () => void;
}

const RENEW_PLAN_OPTIONS = [
  { value: "um_mes", label: "1 Mês (+30 dias)" },
  { value: "uma_semana", label: "1 Semana (+7 dias)" },
  { value: "vitalicio", label: "Vitalício (Sem Expiração)" },
  { value: "custom", label: "Data Personalizada" },
];

export function RenewLicencaModal({
  licenca,
  opened,
  onClose,
  onRenewed,
}: RenewLicencaModalProps) {
  const [tipo, setTipo] = useState<string>("um_mes");
  const [extender, setExtender] = useState<boolean>(true);
  const [customDate, setCustomDate] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (licenca) {
      setTipo(
        licenca.chave_tipo === "vitalicio"
          ? "um_mes"
          : licenca.chave_tipo || "um_mes",
      );
      setExtender(true);
      // Default custom date to 30 days from now or current expiration
      const baseDate = licenca.expira_em
        ? new Date(licenca.expira_em)
        : new Date();
      baseDate.setDate(baseDate.getDate() + 30);
      setCustomDate(baseDate.toISOString().split("T")[0]);
      setError(null);
    }
  }, [licenca, opened]);

  function handleClose() {
    if (loading) return;
    setError(null);
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!licenca) return;

    try {
      setLoading(true);
      setError(null);

      const payload: RenewLicencaData = {
        tipo,
        extender,
      };

      if (tipo === "custom") {
        if (!customDate) {
          setError("Selecione uma data de expiração válida.");
          setLoading(false);
          return;
        }
        // Set custom date to end of day
        const parsed = new Date(`${customDate}T23:59:59.999Z`);
        payload.expira_em = parsed.toISOString();
      }

      const res = await renewLicenca(licenca.id, payload);

      const formattedDate = res.expira_em
        ? new Date(res.expira_em).toLocaleDateString("pt-PT")
        : null;

      notifications.show({
        title: "Licença Renovada",
        message: formattedDate
          ? `Nova validade: ${formattedDate}`
          : "Plano vitalício ativado com sucesso.",
        color: "success",
      });

      onRenewed?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Erro ao renovar licença.";
      setError(msg);
      notifications.show({
        title: "Erro ao renovar",
        message: msg,
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  }

  if (!licenca) return null;

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title={`Renovar Licença — ${licenca.nome_utilizador}`}
      centered
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
      data-testid="modal-renew-licenca"
    >
      <form onSubmit={handleSubmit} data-testid="form-renew-licenca">
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Utilizador: <strong>{licenca.nome_utilizador}</strong> (ID:{" "}
            <code>{licenca.id}</code>)
          </Text>

          <Select
            label="Tipo de Renovação"
            data={RENEW_PLAN_OPTIONS}
            value={tipo}
            onChange={(val) => {
              setTipo(val || "um_mes");
              if (error) setError(null);
            }}
            disabled={loading}
            allowDeselect={false}
            data-testid="select-tipo-renovacao"
          />

          {tipo === "custom" && (
            <TextInput
              type="date"
              label="Data de Expiração Personalizada"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.currentTarget.value);
                if (error) setError(null);
              }}
              error={error}
              required
              disabled={loading}
              data-testid="input-custom-date"
            />
          )}

          <Checkbox
            label="Extender validade atual (acrescenta ao tempo restante em vez de reiniciar hoje)"
            checked={extender}
            onChange={(e) => setExtender(e.currentTarget.checked)}
            disabled={loading || tipo === "vitalicio"}
            data-testid="checkbox-extender"
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button
              variant="default"
              onClick={handleClose}
              disabled={loading}
              data-testid="btn-cancel-renew"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={loading}
              color="brand"
              data-testid="btn-submit-renew-licenca"
            >
              Confirmar Renovação
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
