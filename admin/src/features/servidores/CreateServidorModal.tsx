import { useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Avatar,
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
  faImage,
  faLink,
  faPlus,
  faServer,
  faUpload,
} from "@fortawesome/free-solid-svg-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  createServidor,
  servidorKeys,
  uploadLogo,
  type Servidor,
} from "../../api";
import { slugify } from "./utils";

export interface CreateServidorModalProps {
  opened: boolean;
  onClose: () => void;
  onCreated?: (servidor: Servidor) => void;
}

export function CreateServidorModal({
  opened,
  onClose,
  onCreated,
}: CreateServidorModalProps) {
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [logoMode, setLogoMode] = useState<"file" | "url">("file");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoUrl, setLogoUrl] = useState("");
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-derivar o slug a partir do nome se ainda não foi editado manualmente
  useEffect(() => {
    if (!slugTouched) {
      setSlug(slugify(name));
    }
  }, [name, slugTouched]);

  // Atualizar preview quando o ficheiro local muda
  useEffect(() => {
    if (logoMode === "file") {
      if (logoFile) {
        const objectUrl = URL.createObjectURL(logoFile);
        setLogoPreview(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
      }
      setLogoPreview(null);
    } else {
      setLogoPreview(logoUrl.trim() || null);
    }
  }, [logoFile, logoUrl, logoMode]);

  const resetForm = () => {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setLogoMode("file");
    setLogoFile(null);
    setLogoUrl("");
    setLogoPreview(null);
    setAtivo(true);
    setLoading(false);
    setError(null);
  };

  const handleClose = () => {
    if (loading) return;
    resetForm();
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
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim().toLowerCase();

    if (!trimmedName) {
      setError("O nome do servidor é obrigatório.");
      return;
    }
    if (!trimmedSlug) {
      setError("O identificador (slug) do servidor é obrigatório.");
      return;
    }
    if (!/^[a-z0-9_-]+$/.test(trimmedSlug)) {
      setError(
        "O identificador deve conter apenas letras minúsculas, números e hífen.",
      );
      return;
    }

    try {
      setLoading(true);
      setError(null);

      let finalLogoUrl: string | null = null;
      if (logoMode === "file" && logoFile) {
        const uploadRes = await uploadLogo(logoFile);
        finalLogoUrl = uploadRes.url;
      } else if (logoMode === "url" && logoUrl.trim()) {
        finalLogoUrl = logoUrl.trim();
      }

      const newServer = await createServidor({
        id: trimmedSlug,
        name: trimmedName,
        logo_url: finalLogoUrl,
        ativo,
      });

      notifications.show({
        title: "Servidor Criado",
        message: `O servidor "${newServer.name}" foi criado com sucesso.`,
        color: "success",
      });

      queryClient.invalidateQueries({ queryKey: servidorKeys.all });
      onCreated?.(newServer);
      resetForm();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao criar servidor.";
      setError(msg);
      notifications.show({
        title: "Erro ao Criar Servidor",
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
          <FontAwesomeIcon icon={faServer} />
          <Text fw={600}>Adicionar Novo Servidor GTA</Text>
        </Group>
      }
      centered
      closeOnClickOutside={!loading}
      closeOnEscape={!loading}
      withCloseButton={!loading}
      data-testid="modal-create-servidor"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="form-create-servidor"
      >
        <Stack gap="md">
          {error && (
            <Alert
              color="danger"
              icon={<FontAwesomeIcon icon={faCircleExclamation} />}
              title="Atenção"
              data-testid="alert-create-servidor-error"
            >
              {error}
            </Alert>
          )}

          <TextInput
            label="Nome do Servidor"
            placeholder="ex: Fearless Roleplay"
            description="Nome visível no painel administrativo e relatórios"
            required
            value={name}
            onChange={(e) => {
              setName(e.currentTarget.value);
              if (error) setError(null);
            }}
            disabled={loading}
            autoFocus
            data-testid="input-servidor-name"
          />

          <TextInput
            label="Identificador do Servidor (Slug / ID)"
            placeholder="ex: fearless-rp"
            description="Código único usado pela API e FiveM (letras minúsculas e hífen)"
            required
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.currentTarget.value);
              if (error) setError(null);
            }}
            disabled={loading}
            data-testid="input-servidor-slug"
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
                  { label: "Ficheiro", value: "file" },
                  { label: "URL Direto", value: "url" },
                ]}
                data-testid="segment-logo-mode"
              />
            </Group>

            {logoMode === "file" ? (
              <FileInput
                placeholder="Selecione imagem do logo (PNG, JPG, SVG)"
                accept="image/*"
                leftSection={<FontAwesomeIcon icon={faUpload} />}
                value={logoFile}
                onChange={handleLogoFileChange}
                disabled={loading}
                clearable
                data-testid="input-logo-file"
                fileInputProps={{ id: "input-logo-file-hidden" }}
              />
            ) : (
              <TextInput
                placeholder="https://exemplo.com/logo.png"
                leftSection={<FontAwesomeIcon icon={faLink} />}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.currentTarget.value)}
                disabled={loading}
                data-testid="input-logo-url"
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
            description="Se desativado, os agentes não farão inferências para este servidor"
            checked={ativo}
            onChange={(e) => setAtivo(e.currentTarget.checked)}
            disabled={loading}
            data-testid="switch-servidor-ativo"
          />

          <Group justify="flex-end" gap="sm" mt="md">
            <Button
              variant="default"
              onClick={handleClose}
              disabled={loading}
              data-testid="btn-cancel-create-servidor"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              color="brand"
              loading={loading}
              leftSection={<FontAwesomeIcon icon={faPlus} />}
              data-testid="btn-submit-create-servidor"
            >
              Criar Servidor
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
