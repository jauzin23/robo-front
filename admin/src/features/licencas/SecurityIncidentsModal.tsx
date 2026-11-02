import {
  Badge,
  Button,
  Code,
  Group,
  Loader,
  Modal,
  ScrollArea,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faRotateRight,
  faShieldHalved,
} from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import {
  listIncidentes,
  segurancaKeys,
  type IncidenteSeguranca,
} from "../../api";

export interface SecurityIncidentsModalProps {
  opened: boolean;
  onClose: () => void;
}

function formatIncidentDate(ts: string): string {
  try {
    const d = new Date(ts);
    return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })}`;
  } catch {
    return ts;
  }
}

function getIncidentTypeBadge(tipo: string) {
  switch (tipo.toLowerCase()) {
    case "hwid_mismatch":
      return <Badge color="danger">HWID Incompatível</Badge>;
    case "chave_invalida":
      return <Badge color="warning">Chave Inválida</Badge>;
    case "bloqueado":
      return <Badge color="danger">Acesso Bloqueado</Badge>;
    default:
      return <Badge color="secondary">{tipo}</Badge>;
  }
}

export function SecurityIncidentsModal({
  opened,
  onClose,
}: SecurityIncidentsModalProps) {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: segurancaKeys.incidentes(),
    queryFn: () => listIncidentes({ limit: 100 }),
    enabled: opened,
  });

  const incidents: IncidenteSeguranca[] = data?.rows ?? [];

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Group gap="xs">
          <FontAwesomeIcon icon={faShieldHalved} color="#ef4444" />
          <Text fw={600}>Incidentes de Segurança & Violações</Text>
        </Group>
      }
      size="xl"
      centered
      data-testid="modal-security-incidents"
    >
      <Stack gap="md">
        <Group justify="space-between" align="center">
          <Text size="sm" c="dimmed">
            Registo de incompatibilidades de HWID e tentativas de acesso não
            autorizado.
          </Text>
          <Button
            size="xs"
            variant="light"
            leftSection={<FontAwesomeIcon icon={faRotateRight} />}
            onClick={() => refetch()}
            loading={isFetching}
            data-testid="btn-refresh-incidents"
          >
            Atualizar
          </Button>
        </Group>

        {isLoading ? (
          <Group justify="center" py="xl">
            <Loader size="sm" />
            <Text size="sm" c="dimmed">
              A carregar incidentes de segurança…
            </Text>
          </Group>
        ) : incidents.length === 0 ? (
          <Stack align="center" py="xl" gap="xs">
            <Text c="dimmed" size="sm">
              Nenhum incidente de segurança registado até ao momento.
            </Text>
          </Stack>
        ) : (
          <ScrollArea.Autosize mah={450}>
            <Table striped highlightOnHover withTableBorder withColumnBorders>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Data/Hora</Table.Th>
                  <Table.Th>Tipo</Table.Th>
                  <Table.Th>Utilizador</Table.Th>
                  <Table.Th>HWID Registado vs Tentado</Table.Th>
                  <Table.Th>Detalhes</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {incidents.map((inc) => (
                  <Table.Tr key={inc.id}>
                    <Table.Td style={{ whiteSpace: "nowrap" }}>
                      <Text size="xs">{formatIncidentDate(inc.ts)}</Text>
                    </Table.Td>
                    <Table.Td>{getIncidentTypeBadge(inc.tipo)}</Table.Td>
                    <Table.Td>
                      <Stack gap={2}>
                        <Text size="xs" fw={500}>
                          {inc.nome_utilizador || "Desconhecido"}
                        </Text>
                        {inc.id_utilizador && (
                          <Text size="10px" c="dimmed" ff="monospace">
                            ID: {inc.id_utilizador}
                          </Text>
                        )}
                        {inc.discord_id && (
                          <Text size="10px" c="dimmed">
                            Discord: {inc.discord_id}
                          </Text>
                        )}
                      </Stack>
                    </Table.Td>
                    <Table.Td>
                      <Stack gap={2}>
                        {inc.hwid_registado ? (
                          <Text size="xs">
                            <span style={{ color: "#10b981" }}>Reg:</span>{" "}
                            <Code>{inc.hwid_registado}</Code>
                          </Text>
                        ) : (
                          <Text size="xs" c="dimmed">
                            Reg: (nenhum)
                          </Text>
                        )}
                        {inc.hwid_tentativa && (
                          <Text size="xs">
                            <span style={{ color: "#ef4444" }}>Tent:</span>{" "}
                            <Code>{inc.hwid_tentativa}</Code>
                          </Text>
                        )}
                      </Stack>
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">
                        {typeof inc.detalhes === "string"
                          ? inc.detalhes
                          : inc.detalhes
                            ? JSON.stringify(inc.detalhes)
                            : "—"}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Fechar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
