import { useState, useEffect } from "react";
import { Badge, Box, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCamera,
  faCheck,
  faClock,
  faDesktop,
  faDownload,
} from "@fortawesome/free-solid-svg-icons";

export interface ScreenshotData {
  screenshot_b64: string;
  width?: number;
  height?: number;
  duration_ms?: number;
  timestamp?: string;
  windowTitle?: string;
}

export interface ScreenshotModalProps {
  opened: boolean;
  onClose: () => void;
  screenshotData: ScreenshotData | null;
  sessionId?: string;
}

export function ScreenshotModal({
  opened,
  onClose,
  screenshotData,
  sessionId,
}: ScreenshotModalProps) {
  const [downloaded, setDownloaded] = useState(false);

  const [imageSrc, setImageSrc] = useState("");
  const encoded = screenshotData?.screenshot_b64;
  useEffect(() => {
    setImageSrc("");
    if (!opened || !encoded) return;
    try {
      const binary = atob(encoded.replace(/^data:image\/[^,]+,/, ""));
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], {type: "image/jpeg"}));
      setImageSrc(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      notifications.show({message:"A captura recebida é inválida.",color:"danger"});
    }
  }, [encoded, opened]);
  if (!screenshotData || !imageSrc) return null;

  const handleDownload = () => {
    try {
      const link = document.createElement("a");
      link.href = imageSrc;
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      link.download = `screenshot_${sessionId || "user"}_${ts}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setDownloaded(true);
      notifications.show({
        title: "Sucesso",
        message: "Captura de ecrã descarregada com sucesso.",
        color: "success",
      });
      setTimeout(() => setDownloaded(false), 2500);
    } catch {
      notifications.show({
        title: "Erro",
        message: "Falha ao descarregar captura de ecrã.",
        color: "danger",
      });
    }
  };

  const formattedTime = screenshotData.timestamp
    ? new Date(screenshotData.timestamp).toLocaleTimeString("pt-PT")
    : null;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="xl"
      title={
        <Group gap="xs">
          <FontAwesomeIcon icon={faCamera} />
          <Text fw={600} size="sm">
            Captura de Ecrã em Tempo Real
          </Text>
        </Group>
      }
      centered
      data-testid="screenshot-modal"
    >
      <Stack gap="md">
        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap">
            {screenshotData.width && screenshotData.height && (
              <Badge
                variant="outline"
                color="secondary"
                size="sm"
                leftSection={<FontAwesomeIcon icon={faDesktop} />}
              >
                {screenshotData.width}x{screenshotData.height}
              </Badge>
            )}
            {typeof screenshotData.duration_ms === "number" && (
              <Badge
                variant="outline"
                color="secondary"
                size="sm"
                leftSection={<FontAwesomeIcon icon={faClock} />}
              >
                {screenshotData.duration_ms}ms
              </Badge>
            )}
            {screenshotData.windowTitle && (
              <Badge variant="light" color="brand" size="sm">
                {screenshotData.windowTitle}
              </Badge>
            )}
          </Group>

          {formattedTime && (
            <Text size="xs" c="dimmed">
              Capturado às {formattedTime}
            </Text>
          )}
        </Group>

        <Box
          style={{
            position: "relative",
            borderRadius: "var(--mantine-radius-md)",
            overflow: "hidden",
            border: "1px solid var(--mantine-color-default-border)",
            backgroundColor: "#0b0e14",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            maxHeight: "65vh",
            minHeight: "200px",
          }}
        >
          <img
            src={imageSrc}
            alt="Captura de ecrã da sessão"
            style={{
              width: "100%",
              height: "auto",
              maxHeight: "65vh",
              objectFit: "contain",
              userSelect: "none",
              display: "block",
            }}
          />
        </Box>

        <Group justify="space-between" align="center" mt="xs">
          <Button
            variant="outline"
            size="xs"
            leftSection={
              <FontAwesomeIcon icon={downloaded ? faCheck : faDownload} />
            }
            color={downloaded ? "success" : "brand"}
            onClick={handleDownload}
            data-testid="btn-download-screenshot"
          >
            {downloaded ? "Descarregado" : "Descarregar Imagem"}
          </Button>

          <Button
            variant="subtle"
            color="secondary"
            size="xs"
            onClick={onClose}
            data-testid="btn-close-screenshot"
          >
            Fechar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
