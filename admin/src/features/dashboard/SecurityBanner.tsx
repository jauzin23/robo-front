import { Alert, Anchor, Group, Skeleton, Text } from "@mantine/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { listIncidentes, segurancaKeys } from "../../api";

export interface SecurityBannerProps {
  initialTotal?: number;
}

export function SecurityBanner({ initialTotal }: SecurityBannerProps) {
  const { data, isLoading, isError } = useQuery({
    queryKey: segurancaKeys.incidentes(),
    queryFn: () => listIncidentes({ limit: 5 }),
    initialData:
      initialTotal !== undefined
        ? { rows: [], total: initialTotal }
        : undefined,
  });

  if (isLoading) {
    return (
      <Skeleton height={52} radius="sm" data-testid="security-banner-loading" />
    );
  }

  const total = data?.total ?? 0;
  const isClean = !isError && total === 0;

  if (isError) return <Alert color="orange">Incidentes indisponíveis.</Alert>;
  if (isClean) {
    return (
      <Alert
        variant="light"
        color="success"
        title="Integridade do Sistema"
        icon={<FontAwesomeIcon icon={faShieldHalved} />}
        radius="sm"
        data-testid="security-banner-clean"
      >
        <Text size="sm">
          Integridade nominal. Zero tentativas de violação de HWID detetadas.
        </Text>
      </Alert>
    );
  }

  return (
    <Alert
      variant="light"
      color="warning"
      title="Alerta de Segurança"
      icon={<FontAwesomeIcon icon={faShieldHalved} />}
      radius="sm"
      data-testid="security-banner-warning"
    >
      <Group justify="space-between" align="center" wrap="wrap">
        <Text size="sm">
          {total} alerta(s) de segurança detetados nas tentativas de conexão.
        </Text>
        <Anchor
          component={Link}
          to="/auditoria"
          size="xs"
          fw={600}
          c="orange.9"
          underline="always"
        >
          Ver registos de auditoria &rarr;
        </Anchor>
      </Group>
    </Alert>
  );
}
