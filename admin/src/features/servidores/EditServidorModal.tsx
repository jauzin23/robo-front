import { useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  FileInput,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleExclamation,
  faFloppyDisk,
  faImage,
  faLink,
  faPen,
  faUpload,
} from "@fortawesome/free-solid-svg-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  resolveImageUrl,
  servidorKeys,
  updateServidor,
  uploadLogo,
  type Servidor,
} from "../../api";

export interface EditServidorModalProps {
  opened: boolean;
  onClose: () => void;
  servidor: Servidor | null;
  onUpdated?: (servidor: Servidor) => void;
}

export function EditServidorModal({
  opened,
  onClose,
  servidor,
  onUpdated,
}: EditServidorModalProps) {
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [logoMode, setLogoMode] = useState<"file" | "url">("url");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState("");
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (servidor && opened) {
      setName(servidor.name);
      setAtivo(Boolean(servidor.ativo));
      const currentLogo = servidor.logo_url || "";
      setLogoUrl(currentLogo);
      setLogoFile(null);
      setLogoMode(currentLogo ? "url" : "file");
      setLogoPreview(resolveImageUrl(currentLogo));
      setError(null);
      setLoading(false);
    }
  }, [servidor, opened]);

  useEffect(() => {
    if (logoMode === "file") {
      if (logoFile) {
        const objectUrl = URL.createObjectURL(logoFile);
        setLogoPreview(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
      }
      setLogoPreview(resolveImageUrl(servidor?.logo_url));
    } else {
      setLogoPreview(resolveImageUrl(logoUrl.trim()));
    }
  }, [logoFile, logoUrl, logoMode, servidor]);

  const handleClose = () => {
    if (loading) return;
    setError(null);
    onClose();
  };

  const handleLogoFileChange = (file: File | null) => {
    setError(null);
    if (!file) {
      setLogoFile(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setError(
        "Por favor selecione um ficheiro de imagem válido (PNG, JPG, SVG, WebP).",
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("O ficheiro de logótipo não pode exceder 5MB.");
      return;
    }
    setLogoFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!servidor) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("O nome do servidor é obrigatório.");
      return;
    }

    try {
      setLoading(true);
      setError(null);

      let finalLogoUrl = servidor.logo_url;
      if (logoMode === "file" && logoFile) {
        const uploadRes = await uploadLogo(logoFile);
        finalLogoUrl = uploadRes.url;
      } else if (logoMode === "url") {
        finalLogoUrl = logoUrl.trim() || null;
      }

      const updated = await updateServidor(servidor.id, {
        name: trimmedName,
        logo_url: finalLogoUrl,
        ativo,
      });

      notifications.show({
        title: "Servidor Atualizado",
        message: `As alterações ao servidor "${updated.name}" foram guardadas.`,
        color: "success",
      });

      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
      onUpdated?.(updated);
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao atualizar servidor.";
      setError(msg);
      notifications.show({
        title: "Erro ao Atualizar",
        message: msg,
        color: "danger",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title={
        <Group gap="xs">
          <FontAwesomeIcon icon={faPen} />
          <Text fw={600}>Editar Servidor</Text>
        </Group>
      }
      centered
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
      data-testid="modal-edit-servidor"
    >
      <form onSubmit={handleSubmit} noValidate data-testid="form-edit-servidor">
        <Stack gap="md">
          {servidor && (
            <Group justify="space-between" align="center">
              <Text size="sm" c="dimmed">
                ID do Servidor:
              </Text>
              <Badge variant="outline" size="md">
                {servidor.id}
              </Badge>
            </Group>
          )}

          {error && (
            <Alert
              color="danger"
              icon={<FontAwesomeIcon icon={faCircleExclamation} />}
              title="Atenção"
              data-testid="alert-edit-servidor-error"
            >
              {error}
            </Alert>
          )}

          <TextInput
            label="Nome do Servidor"
            required
            value={name}
            onChange={(e) => {
              setName(e.currentTarget.value);
              if (error) setError(null);
            }}
            disabled={loading}
            data-testid="input-edit-servidor-name"
          />

          <div>
            <Group justify="space-between" align="center" mb={6}>
              <Text size="sm" fw={500}>
                Logótipo do Servidor
              </Text>
              <SegmentedControl
                size="xs"
                value={logoMode}
                onChange={(val) => setLogoMode(val as "file" | "url")}
                disabled={loading}
                data={[
                  { label: "URL", value: "url" },
                  { label: "Novo Ficheiro", value: "file" },
                ]}
                data-testid="segment-edit-logo-mode"
              />
            </Group>

            {logoMode === "file" ? (
              <FileInput
                placeholder="Selecione nova imagem do logo"
                accept="image/*"
                leftSection={<FontAwesomeIcon icon={faUpload} />}
                value={logoFile}
                onChange={handleLogoFileChange}
                disabled={loading}
                clearable
                data-testid="input-edit-logo-file"
                fileInputProps={{ id: "input-edit-logo-file-hidden" }}
              />
            ) : (
              <TextInput
                placeholder="https://exemplo.com/logo.png"
                leftSection={<FontAwesomeIcon icon={faLink} />}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.currentTarget.value)}
                disabled={loading}
                data-testid="input-edit-logo-url"
              />
            )}

            {logoPreview && (
              <Group gap="sm" mt="xs" align="center">
                <Avatar
                  src={logoPreview}
                  alt="Pré-visualização do logo"
                  radius="sm"
                  size="md"
                  color="brand"
                >
                  <FontAwesomeIcon icon={faImage} />
                </Avatar>
                <Text size="xs" c="dimmed">
                  Pré-visualização do logótipo
                </Text>
              </Group>
            )}
          </div>

          <Switch
            label="Servidor Ativo"
            description="Se desativado, o servidor fica inativo para novas sessões"
            checked={ativo}
            onChange={(e) => setAtivo(e.currentTarget.checked)}
            disabled={loading}
            data-testid="switch-edit-servidor-ativo"
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button
              variant="default"
              onClick={handleClose}
              disabled={loading}
              data-testid="btn-cancel-edit-servidor"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              color="brand"
              loading={loading}
              leftSection={<FontAwesomeIcon icon={faFloppyDisk} />}
              data-testid="btn-submit-edit-servidor"
            >
              Guardar Alterações
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
