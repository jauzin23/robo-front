import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Code,
  Divider,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBolt,
  faCheckCircle,
  faCircleInfo,
  faFloppyDisk,
  faRotateLeft,
  faServer,
  faSliders,
  faTrashCan,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import { useQueryClient } from "@tanstack/react-query";
import { getApiUrl, setApiUrl } from "../api";
import { Page } from "../components/Page";

export type ConnectionStatus = "idle" | "testing" | "online" | "error";

export function Definicoes() {
  const queryClient = useQueryClient();

  // Active and custom URL state
  const [currentUrl, setCurrentUrl] = useState(() => getApiUrl());
  const [inputUrl, setInputUrl] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("admin_api_url") || getApiUrl();
    }
    return getApiUrl();
  });
  const [hasCustomUrl, setHasCustomUrl] = useState(() => {
    if (typeof window !== "undefined") {
      return Boolean(localStorage.getItem("admin_api_url"));
    }
    return false;
  });

  // Connection testing state
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [latency, setLatency] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTestedAt, setLastTestedAt] = useState<Date | null>(null);
  const [isClearingCache, setIsClearingCache] = useState(false);

  // Ping / Test connection function
  const testConnection = useCallback(
    async (urlToTest?: string, notifyOnSuccess: boolean = false) => {
      const target = (urlToTest || currentUrl).trim().replace(/\/+$/, "");
      const pingEndpoint = `${target}/health`;

      setStatus("testing");
      setErrorMessage(null);

      const start = performance.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      try {
        const response = await fetch(pingEndpoint, {
          method: "GET",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        setLastTestedAt(new Date());

        if (response.ok) {
          setStatus("online");
          setLatency(latencyMs);
          setErrorMessage(null);

          if (notifyOnSuccess) {
            notifications.show({
              title: "Conexão Bem-Sucedida",
              message: `API online respondendo em ${latencyMs} ms (${target}).`,
              color: "success",
            });
          }
        } else {
          setStatus("error");
          setLatency(null);
          setErrorMessage(
            `Servidor respondeu com código HTTP ${response.status} (${response.statusText || "Erro"}).`,
          );

          if (notifyOnSuccess) {
            notifications.show({
              title: "Erro de Resposta da API",
              message: `Servidor retornou status ${response.status}.`,
              color: "danger",
            });
          }
        }
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        const message =
          err instanceof Error
            ? err.name === "AbortError"
              ? "Tempo limite excedido ao ligar à API (timeout 6s)."
              : err.message
            : "Falha de comunicação de rede.";

        setStatus("error");
        setLatency(null);
        setErrorMessage(message);
        setLastTestedAt(new Date());

        if (notifyOnSuccess) {
          notifications.show({
            title: "Falha na Ligação",
            message: `Não foi possível contactar ${target} (${latencyMs} ms).`,
            color: "danger",
          });
        }
      }
    },
    [currentUrl],
  );

  // Auto-ping on initial mount
  useEffect(() => {
    testConnection(getApiUrl(), false);
  }, [testConnection]);

  // Handle Save Custom URL
  const handleSaveUrl = async () => {
    const trimmed = inputUrl.trim();
    if (!trimmed) {
      notifications.show({
        title: "URL Inválida",
        message: "Por favor insira um endereço de API válido.",
        color: "warning",
      });
      return;
    }

    setApiUrl(trimmed);
    const updatedUrl = getApiUrl();
    setCurrentUrl(updatedUrl);
    setHasCustomUrl(true);

    notifications.show({
      title: "Definições Guardadas",
      message: `URL da API atualizada para "${updatedUrl}".`,
      color: "success",
    });

    await testConnection(updatedUrl, true);
  };

  // Handle Restore Default URL
  const handleRestoreDefault = async () => {
    setApiUrl(null);
    const defaultUrl = getApiUrl();
    setCurrentUrl(defaultUrl);
    setInputUrl(defaultUrl);
    setHasCustomUrl(false);

    notifications.show({
      title: "Restaurado Padrão",
      message: `URL da API restaurada para a predefinição do sistema (${defaultUrl}).`,
      color: "info",
    });

    await testConnection(defaultUrl, true);
  };

  // Handle Clear Cache
  const handleClearCache = async () => {
    try {
      setIsClearingCache(true);
      queryClient.clear();
      await queryClient.refetchQueries();

      notifications.show({
        title: "Cache Limpa",
        message:
          "A cache do cliente foi limpa com sucesso e todas as consultas foram renovadas.",
        color: "success",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido.";
      notifications.show({
        title: "Erro ao Limpar Cache",
        message: msg,
        color: "danger",
      });
    } finally {
      setIsClearingCache(false);
    }
  };

  // Environment metadata
  const hostname =
    typeof window !== "undefined" && window.location
      ? window.location.hostname || "localhost"
      : "localhost";
  const protocol =
    typeof window !== "undefined" && window.location
      ? window.location.protocol
      : "http:";
  const port =
    typeof window !== "undefined" && window.location && window.location.port
      ? window.location.port
      : "Padrão (80/443)";
  const appVersion = "2.0.0";
  const envMode =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.MODE || "production"
      : "production";

  return (
    <Page title="Definições do Sistema e Conexão">
      <Stack gap="lg">
        {/* Card 1: Connection Settings */}
        <Card withBorder radius="md" p="lg">
          <Stack gap="md">
            <Group justify="space-between" align="flex-start" wrap="wrap">
              <div>
                <Group gap="xs">
                  <ThemeIcon color="brand" variant="light" size="lg">
                    <FontAwesomeIcon icon={faServer} />
                  </ThemeIcon>
                  <div>
                    <Text fw={700} size="md">
                      Conexão com a API VaiVarrer
                    </Text>
                    <Text size="xs" c="dimmed">
                      Controle o endpoint de backend utilizado para todas as
                      operações administrativas.
                    </Text>
                  </div>
                </Group>
              </div>

              {/* Status Badge */}
              <Group gap="xs">
                {status === "testing" && (
                  <Badge
                    color="info"
                    size="lg"
                    variant="light"
                    leftSection={<Loader size="xs" color="info" />}
                  >
                    A testar conexão…
                  </Badge>
                )}
                {status === "online" && (
                  <Badge
                    color="success"
                    size="lg"
                    variant="light"
                    leftSection={<FontAwesomeIcon icon={faCheckCircle} />}
                  >
                    Online {latency !== null ? `(${latency} ms)` : ""}
                  </Badge>
                )}
                {status === "error" && (
                  <Badge
                    color="danger"
                    size="lg"
                    variant="light"
                    leftSection={
                      <FontAwesomeIcon icon={faTriangleExclamation} />
                    }
                  >
                    Inacessível / Erro
                  </Badge>
                )}
                {status === "idle" && (
                  <Badge color="secondary" size="lg" variant="light">
                    Não testado
                  </Badge>
                )}
              </Group>
            </Group>

            <Divider />

            {/* Current Active URL Display */}
            <Paper p="sm" withBorder bg="dark.7" radius="sm">
              <Group justify="space-between" wrap="wrap">
                <div>
                  <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                    URL Ativa da API em Utilização:
                  </Text>
                  <Group gap="xs" mt={4}>
                    <Code style={{ fontWeight: 700 }}>{currentUrl}</Code>
                    {hasCustomUrl ? (
                      <Badge size="xs" color="warning" variant="dot">
                        Personalizada (localStorage)
                      </Badge>
                    ) : (
                      <Badge size="xs" color="brand" variant="dot">
                        Padrão do Sistema
                      </Badge>
                    )}
                  </Group>
                </div>
                {lastTestedAt && (
                  <Text size="xs" c="dimmed">
                    Última verificação:{" "}
                    {lastTestedAt.toLocaleTimeString("pt-PT")}
                  </Text>
                )}
              </Group>
            </Paper>

            {/* Error banner if offline */}
            {status === "error" && errorMessage && (
              <Alert
                color="danger"
                title="Erro de Conectividade"
                icon={<FontAwesomeIcon icon={faTriangleExclamation} />}
                variant="light"
              >
                <Text size="sm">{errorMessage}</Text>
                <Text size="xs" c="dimmed" mt={4}>
                  Certifique-se de que o backend está em execução e acessível
                  via CORS na rota /health.
                </Text>
              </Alert>
            )}

            {/* Custom URL Input Form */}
            <Stack gap="xs">
              <TextInput
                label="Endereço Personalizado da API"
                description="Altere a URL de comunicação caso esteja a utilizar um servidor de desenvolvimento ou proxy local (ex: http://127.0.0.1:3001)."
                placeholder="https://vaivarrer.jauzin23.com"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.currentTarget.value)}
                leftSection={<FontAwesomeIcon icon={faSliders} />}
              />

              <Group gap="xs" mt="xs">
                <Button
                  variant="filled"
                  color="brand"
                  leftSection={<FontAwesomeIcon icon={faFloppyDisk} />}
                  onClick={handleSaveUrl}
                >
                  Guardar
                </Button>
                <Button
                  variant="default"
                  leftSection={<FontAwesomeIcon icon={faRotateLeft} />}
                  onClick={handleRestoreDefault}
                >
                  Restaurar Padrão
                </Button>
                <Button
                  variant="light"
                  color="info"
                  leftSection={<FontAwesomeIcon icon={faBolt} />}
                  onClick={() => testConnection(inputUrl, true)}
                  loading={status === "testing"}
                >
                  Testar Conexão
                </Button>
              </Group>
            </Stack>
          </Stack>
        </Card>

        {/* Card 2: System Diagnostics & Cache */}
        <Card withBorder radius="md" p="lg">
          <Stack gap="md">
            <Group justify="space-between" align="flex-start" wrap="wrap">
              <Group gap="xs">
                <ThemeIcon color="info" variant="light" size="lg">
                  <FontAwesomeIcon icon={faCircleInfo} />
                </ThemeIcon>
                <div>
                  <Text fw={700} size="md">
                    Diagnóstico do Sistema & Cache
                  </Text>
                  <Text size="xs" c="dimmed">
                    Metadados do ambiente de execução e gestão de estado em
                    memória.
                  </Text>
                </div>
              </Group>

              {/* Clear Cache Button */}
              <Button
                variant="light"
                color="danger"
                leftSection={<FontAwesomeIcon icon={faTrashCan} />}
                onClick={handleClearCache}
                loading={isClearingCache}
              >
                Limpar Cache
              </Button>
            </Group>

            <Divider />

            {/* Metadata Table / Grid */}
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Versão da Aplicação
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  v{appVersion}
                </Text>
              </Paper>

              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Ambiente
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  {envMode}
                </Text>
              </Paper>

              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Protocolo
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  {protocol}
                </Text>
              </Paper>

              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Hostname Local
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  {hostname}
                </Text>
              </Paper>

              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Porta
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  {port}
                </Text>
              </Paper>

              <Paper p="sm" withBorder radius="sm">
                <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                  Framework & UI
                </Text>
                <Text size="sm" fw={600} mt={4}>
                  Mantine v7 + Vite 6
                </Text>
              </Paper>
            </SimpleGrid>
          </Stack>
        </Card>
      </Stack>
    </Page>
  );
}
