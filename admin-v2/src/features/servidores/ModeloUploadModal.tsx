import { useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Badge,
  Button,
  FileInput,
  Group,
  Modal,
  Progress,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpFromBracket,
  faCircleExclamation,
  faFileCode,
} from "@fortawesome/free-solid-svg-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  servidorKeys,
  uploadModelWithProgress,
  type Servidor,
} from "../../api";
import { bumpSemver, formatBytes, isValidSemver } from "./utils";

export interface ModeloUploadModalProps {
  opened: boolean;
  onClose: () => void;
  servidor: Servidor | null;
  onUploaded?: () => void;
}

export function ModeloUploadModal({
  opened,
  onClose,
  servidor,
  onUploaded,
}: ModeloUploadModalProps) {
  const queryClient = useQueryClient();

  const [version, setVersion] = useState("1.0.0");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [bytes, setBytes] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: 0,
  });
  const [error, setError] = useState<string | null>(null);

  // Determinar sugestão de próxima versão quando o servidor é carregado
  useEffect(() => {
    if (!servidor) {
      setVersion("1.0.0");
      return;
    }
    const modelos = servidor.modelos || [];
    if (modelos.length === 0) {
      setVersion("1.0.0");
    } else {
      // Procurar último modelo ou modelo marcado com is_latest
      const latest =
        modelos.find((m) => m.is_latest) || modelos[modelos.length - 1];
      if (latest?.version) {
        setVersion(bumpSemver(latest.version, "patch"));
      } else {
        setVersion("1.0.0");
      }
    }
    setFile(null);
    setProgress(0);
    setBytes({ loaded: 0, total: 0 });
    setError(null);
    setUploading(false);
  }, [servidor, opened]);

  const handleClose = () => {
    if (uploading) return;
    setError(null);
    setProgress(0);
    setFile(null);
    onClose();
  };

  const handleFileChange = (newFile: File | null) => {
    setError(null);
    if (!newFile) {
      setFile(null);
      return;
    }
    const lowerName = newFile.name.toLowerCase();
    if (!lowerName.endsWith(".pt") && !lowerName.endsWith(".onnx")) {
      setError(
        "O ficheiro deve ter a extensão .pt ou .onnx (modelo PyTorch ou ONNX).",
      );
      setFile(null);
      return;
    }
    setFile(newFile);
  };

  const handleBump = (type: "patch" | "minor" | "major") => {
    setVersion((curr) => bumpSemver(curr, type));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!servidor) return;

    const trimmedVersion = version.trim();
    if (!trimmedVersion) {
      setError("A versão é obrigatória.");
      return;
    }
    if (!isValidSemver(trimmedVersion)) {
      setError("A versão deve seguir o formato semântico (ex: 1.0.0).");
      return;
    }
    if (!file) {
      setError("Por favor, selecione um ficheiro de modelo (.pt ou .onnx).");
      return;
    }

    // Verificar se já existe modelo com esta versão
    const existeVersao = servidor.modelos?.some(
      (m) => m.version.toLowerCase() === trimmedVersion.toLowerCase(),
    );
    if (existeVersao) {
      setError(
        `Já existe um modelo com a versão v${trimmedVersion} neste servidor. Escolha outra versão.`,
      );
      return;
    }

    try {
      setUploading(true);
      setError(null);
      setProgress(0);
      setBytes({ loaded: 0, total: file.size });

      await uploadModelWithProgress(
        servidor.id,
        trimmedVersion,
        file,
        (percent, loaded, total) => {
          setProgress(percent);
          setBytes({ loaded, total });
        },
      );

      notifications.show({
        title: "Modelo Carregado com Sucesso",
        message: `O modelo v${trimmedVersion} (${file.name}) foi enviado para "${servidor.name}".`,
        color: "success",
      });

      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
      onUploaded?.();
      handleClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao carregar modelo neural.";
      setError(msg);
      notifications.show({
        title: "Erro no Upload do Modelo",
        message: msg,
        color: "danger",
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title={
        <Group gap="xs">
          <FontAwesomeIcon icon={faArrowUpFromBracket} />
          <Text fw={600}>Upload de Modelo YOLO</Text>
        </Group>
      }
      centered
      closeOnClickOutside={!uploading}
      closeOnEscape={!uploading}
      withCloseButton={!uploading}
      data-testid="modal-upload-modelo"
    >
      <form onSubmit={handleSubmit} noValidate data-testid="form-upload-modelo">
        <Stack gap="md">
          {servidor && (
            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">
                Servidor de destino:
              </Text>
              <Badge color="brand" variant="light" size="sm">
                {servidor.name} ({servidor.id})
              </Badge>
            </Group>
          )}

          {error && (
            <Alert
              color="danger"
              icon={<FontAwesomeIcon icon={faCircleExclamation} />}
              title="Atenção"
              data-testid="alert-upload-error"
            >
              {error}
            </Alert>
          )}

          <div>
            <TextInput
              label="Versão do Modelo"
              description="Identificador SemVer da nova iteração do modelo"
              placeholder="ex: 1.0.0"
              required
              value={version}
              onChange={(e) => {
                setVersion(e.currentTarget.value);
                if (error) setError(null);
              }}
              disabled={uploading}
              data-testid="input-modelo-version"
            />
            <Group gap="xs" mt={6}>
              <Text size="xs" c="dimmed">
                Incrementar:
              </Text>
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() => handleBump("patch")}
                disabled={uploading}
                data-testid="btn-bump-patch"
              >
                + Patch
              </Button>
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() => handleBump("minor")}
                disabled={uploading}
                data-testid="btn-bump-minor"
              >
                + Minor
              </Button>
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() => handleBump("major")}
                disabled={uploading}
                data-testid="btn-bump-major"
              >
                + Major
              </Button>
            </Group>
          </div>

          <FileInput
            label="Ficheiro do Modelo (.pt ou .onnx)"
            description="Formatos suportados: PyTorch (.pt) ou Open Neural Network Exchange (.onnx)"
            placeholder="Selecione ou arraste o ficheiro de modelo"
            accept=".pt,.onnx"
            leftSection={<FontAwesomeIcon icon={faFileCode} />}
            value={file}
            onChange={handleFileChange}
            disabled={uploading}
            required
            clearable={!uploading}
            data-testid="input-modelo-file"
            fileInputProps={{ id: "input-modelo-file-hidden" }}
          />

          {file && (
            <Group justify="space-between" align="center" px="xs">
              <Text size="xs" c="dimmed" truncate maw={240}>
                {file.name}
              </Text>
              <Badge variant="outline" size="sm">
                {formatBytes(file.size)}
              </Badge>
            </Group>
          )}

          {uploading && (
            <Stack gap="xs" data-testid="upload-progress-container">
              <Group justify="space-between" align="center">
                <Text size="xs" fw={600}>
                  A carregar modelo...
                </Text>
                <Text size="xs" fw={700} c="brand">
                  {progress}%
                </Text>
              </Group>

              <Progress
                value={progress}
                color="brand"
                size="lg"
                radius="sm"
                animated
                data-testid="upload-progress-bar"
              />

              <Group justify="space-between" align="center">
                <Text size="xs" c="dimmed">
                  Enviados {formatBytes(bytes.loaded)} de{" "}
                  {formatBytes(bytes.total)}
                </Text>
                <Text size="xs" c="dimmed">
                  Não feche esta janela
                </Text>
              </Group>
            </Stack>
          )}

          <Group justify="flex-end" gap="sm" mt="md">
            <Button
              variant="default"
              onClick={handleClose}
              disabled={uploading}
              data-testid="btn-cancel-upload"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              color="brand"
              loading={uploading}
              disabled={!file || !version.trim()}
              leftSection={<FontAwesomeIcon icon={faArrowUpFromBracket} />}
              data-testid="btn-submit-upload-modelo"
            >
              {uploading ? "A enviar..." : "Enviar Modelo"}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
