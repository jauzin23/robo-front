import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera } from "@fortawesome/free-solid-svg-icons";
import { ApiError, screenshotSessao, type Sessao } from "../../api";
import { ScreenshotModal, type ScreenshotData } from "./ScreenshotModal";

const TIMEOUT_MS = 30_000;

function showError(message: string) {
  notifications.show({
    title: "Falha na Captura",
    message,
    color: "danger",
    autoClose: 5000,
  });
}

interface ScreenshotButtonProps {
  sessao: Sessao;
  detail?: boolean;
  onSuccess?: (data: ScreenshotData, sessao: Sessao) => void;
}

export function ScreenshotButton({
  sessao,
  detail = false,
  onSuccess,
}: ScreenshotButtonProps) {
  const [pending, setPending] = useState(false);
  const [image, setImage] = useState<ScreenshotData | null>(null);
  const current = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, []);

  async function requestScreenshot() {
    if (current.current) return;
    if (!navigator.onLine) {
      showError("Sem ligação à rede. O pedido não foi enviado.");
      return;
    }

    const controller = new AbortController();
    current.current = controller;
    setPending(true);

    // Libertar o botão mesmo que o transporte ignore o cancelamento.
    function expire() {
      controller.abort();
      current.current = null;
      setPending(false);
      showError("O painel não recebeu a captura em 30 segundos.");
    }
    const deadline = Date.now() + TIMEOUT_MS;
    const timer = setTimeout(expire, TIMEOUT_MS);
    controller.signal.addEventListener("abort", () => clearTimeout(timer), {
      once: true,
    });

    try {
      const result = await screenshotSessao(sessao.id, controller.signal);
      if (controller.signal.aborted) return;
      if (Date.now() >= deadline) return expire();

      const data: ScreenshotData = {
        screenshot_b64: result.screenshot_b64,
        width: result.width,
        height: result.height,
        duration_ms: result.duration_ms,
        timestamp: new Date().toISOString(),
        windowTitle: sessao.janela_processo || "FiveM",
      };
      setImage(data);
      notifications.show({
        title: "Captura Obtida",
        message: `Imagem capturada com sucesso em ${result.duration_ms}ms!`,
        color: "success",
        autoClose: 3000,
      });
      onSuccess?.(data, sessao);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) {
        showError("O Print requer uma sessão de administrador autenticada.");
        return;
      }
      showError(
        error instanceof Error
          ? error.message
          : "Erro ao obter captura de ecrã.",
      );
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setPending(false);
      }
    }
  }

  return (
    <>
      <Button
        size="xs"
        variant={detail ? "filled" : "outline"}
        color="brand"
        leftSection={<FontAwesomeIcon icon={faCamera} />}
        loading={pending}
        onClick={requestScreenshot}
        title="Tirar print da tela do utilizador em tempo real"
        data-testid={detail ? "btn-print-realtime" : `btn-print-${sessao.id}`}
      >
        {pending ? "A capturar..." : detail ? "Print em Tempo Real" : "Print"}
      </Button>

      {image && (
        <ScreenshotModal
          opened
          onClose={() => setImage(null)}
          screenshotData={image}
          sessionId={sessao.id}
        />
      )}
    </>
  );
}
