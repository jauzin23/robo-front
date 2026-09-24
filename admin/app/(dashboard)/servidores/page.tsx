"use client";

import * as React from "react";
import {
  apiGet,
  apiPost,
  apiPatch,
  apiDelete,
  uploadLogo,
  uploadModelWithProgress,
  downloadModel,
  resolveImageUrl,
} from "@/lib/api";
import { copyToClipboard } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  CardAction,
} from "@/components/ui/card";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ServerIcon,
  PlusIcon,
  UploadIcon,
  Trash2Icon,
  CpuIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  AlertTriangleIcon,
  SearchIcon,
  ImageIcon,
  XIcon,
  CopyIcon,
  CheckIcon,
  LayoutGridIcon,
  ListIcon,
  PencilIcon,
  FileUpIcon,
  DownloadIcon,
  SparklesIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { toast } from "sonner";

interface Modelo {
  id: string;
  version: string;
  filename: string;
  size_bytes: number;
  sha256?: string;
  is_latest: boolean;
  criado_em: string;
}

export interface OcrCropConfig {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export interface OcrPreConfig {
  upscale?: number;
  threshold?: number;
  use_threshold?: boolean;
  invert?: boolean;
  blur?: number;
}

export interface OcrConfig {
  crop?: OcrCropConfig;
  preprocessing?: OcrPreConfig;
}

interface Servidor {
  id: string;
  name: string;
  logo_url: string | null;
  ativo: boolean;
  criado_em?: string;
  modelos: Modelo[] | null;
  ocr_config?: OcrConfig | null;
}

function slugify(text: string): string {
  return text
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function bumpSemver(
  version: string,
  type: "patch" | "minor" | "major",
): string {
  const match = version.match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) return "1.0.0";
  let [, majorStr, minorStr, patchStr] = match;
  let major = parseInt(majorStr, 10);
  let minor = parseInt(minorStr, 10);
  let patch = parseInt(patchStr, 10);

  if (type === "major") {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (type === "minor") {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}

export default function ServidoresPage() {
  const [servidores, setServidores] = React.useState<Servidor[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "todos" | "ativos" | "inativos" | "com_modelos" | "sem_modelos"
  >("todos");
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");
  const [copiedHash, setCopiedHash] = React.useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [createSlug, setCreateSlug] = React.useState("");
  const [createSlugTouched, setCreateSlugTouched] = React.useState(false);
  const [createLogoFile, setCreateLogoFile] = React.useState<File | null>(null);
  const [createLogoPreview, setCreateLogoPreview] = React.useState<
    string | null
  >(null);
  const [createUseUrl, setCreateUseUrl] = React.useState(false);
  const [createLogoUrl, setCreateLogoUrl] = React.useState("");
  const [createIsActive, setCreateIsActive] = React.useState(true);
  const [createAttachModel, setCreateAttachModel] = React.useState(false);
  const [createModelFile, setCreateModelFile] = React.useState<File | null>(
    null,
  );
  const [createModelVersion, setCreateModelVersion] = React.useState("1.0.0");
  const [createLoading, setCreateLoading] = React.useState(false);
  const [createProgress, setCreateProgress] = React.useState(0);
  const [createStepMessage, setCreateStepMessage] = React.useState("");

  const [uploadServer, setUploadServer] = React.useState<Servidor | null>(null);
  const [uploadModelVersion, setUploadModelVersion] = React.useState("1.0.0");
  const [uploadModelFile, setUploadModelFile] = React.useState<File | null>(
    null,
  );
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [uploadBytes, setUploadBytes] = React.useState<{
    loaded: number;
    total: number;
  }>({
    loaded: 0,
    total: 0,
  });

  const [editServer, setEditServer] = React.useState<Servidor | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editLogoFile, setEditLogoFile] = React.useState<File | null>(null);
  const [editLogoPreview, setEditLogoPreview] = React.useState<string | null>(
    null,
  );
  const [editLogoUrl, setEditLogoUrl] = React.useState("");
  const [editUseUrl, setEditUseUrl] = React.useState(false);
  const [editIsActive, setEditIsActive] = React.useState(true);
  const [editing, setEditing] = React.useState(false);

  const [deletingModel, setDeletingModel] = React.useState<{
    serverId: string;
    modelId: string;
    version: string;
  } | null>(null);
  const [deletingModelLoading, setDeletingModelLoading] = React.useState(false);

  const [deletingServer, setDeletingServer] = React.useState<Servidor | null>(
    null,
  );
  const [deletingPermanent, setDeletingPermanent] = React.useState(false);
  const [deletingServerLoading, setDeletingServerLoading] =
    React.useState(false);
  const [downloadingModelId, setDownloadingModelId] = React.useState<string | null>(null);

  const [ocrServer, setOcrServer] = React.useState<Servidor | null>(null);
  const [ocrCropTop, setOcrCropTop] = React.useState<number>(0.94);
  const [ocrCropBottom, setOcrCropBottom] = React.useState<number>(1.0);
  const [ocrCropLeft, setOcrCropLeft] = React.useState<number>(0.15);
  const [ocrCropRight, setOcrCropRight] = React.useState<number>(0.45);
  const [ocrUpscale, setOcrUpscale] = React.useState<number>(1);
  const [ocrThreshold, setOcrThreshold] = React.useState<number>(150);
  const [ocrUseThreshold, setOcrUseThreshold] = React.useState<boolean>(false);
  const [ocrInvert, setOcrInvert] = React.useState<boolean>(false);
  const [ocrBlur, setOcrBlur] = React.useState<number>(0);
  const [ocrSaving, setOcrSaving] = React.useState<boolean>(false);

  const openOcrModalForServer = (srv: Servidor) => {
    setOcrServer(srv);
    const cfg = srv.ocr_config;
    const crop = cfg?.crop || {};
    const pre = cfg?.preprocessing || {};
    setOcrCropTop(crop.top ?? 0.94);
    setOcrCropBottom(crop.bottom ?? 1.0);
    setOcrCropLeft(crop.left ?? 0.15);
    setOcrCropRight(crop.right ?? 0.45);
    setOcrUpscale(pre.upscale ?? 1);
    setOcrThreshold(pre.threshold ?? 150);
    setOcrUseThreshold(pre.use_threshold ?? false);
    setOcrInvert(pre.invert ?? false);
    setOcrBlur(pre.blur ?? 0);
  };

  const applyAtlanticPreset = () => {
    setOcrCropTop(0.94);
    setOcrCropBottom(1.0);
    setOcrCropLeft(0.15);
    setOcrCropRight(0.45);
    setOcrUpscale(1);
    setOcrThreshold(150);
    setOcrUseThreshold(false);
    setOcrInvert(false);
    setOcrBlur(0);
    toast.info("Valores padrão Atlantic RP repostos.");
  };

  async function handleSaveOcrConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!ocrServer) return;
    try {
      setOcrSaving(true);
      const newConfig: OcrConfig = {
        crop: {
          top: Number(ocrCropTop),
          bottom: Number(ocrCropBottom),
          left: Number(ocrCropLeft),
          right: Number(ocrCropRight),
        },
        preprocessing: {
          upscale: Number(ocrUpscale),
          threshold: Number(ocrThreshold),
          use_threshold: Boolean(ocrUseThreshold),
          invert: Boolean(ocrInvert),
          blur: Number(ocrBlur),
        },
      };

      await apiPatch(`/admin/servidores/${ocrServer.id}`, {
        ocr_config: newConfig,
      });

      toast.success(`Configuração OCR para "${ocrServer.name}" guardada com sucesso!`);
      setOcrServer(null);
      await loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao guardar configuração OCR");
    } finally {
      setOcrSaving(false);
    }
  }

  const handleDownloadModel = async (
    serverId: string,
    modelId: string,
    serverName: string,
    version: string,
  ) => {
    try {
      setDownloadingModelId(modelId);
      toast.info(`A preparar download do modelo v${version}...`);
      await downloadModel(serverId, modelId, `${serverName}-v${version}`);
      toast.success(`Modelo v${version} descarregado com sucesso!`);
    } catch (err: any) {
      toast.error(err.message || "Erro ao descarregar modelo");
    } finally {
      setDownloadingModelId(null);
    }
  };

  const loadServidores = React.useCallback(async (showToast = false) => {
    try {
      setLoading(true);
      const res = await apiGet("/admin/servidores");
      setServidores(res || []);
      if (showToast) toast.success("Lista de servidores atualizada!");
    } catch (err: any) {
      toast.error(err.message || "Falha ao carregar servidores");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadServidores();
  }, [loadServidores]);

  React.useEffect(() => {
    if (!createSlugTouched) {
      setCreateSlug(slugify(createName));
    }
  }, [createName, createSlugTouched]);

  const handleLogoFileChange = (file: File | null) => {
    if (!file) {
      setCreateLogoFile(null);
      setCreateLogoPreview(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error(
        "Por favor, selecione um ficheiro de imagem válido (PNG, JPG, SVG, WebP)",
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("O ficheiro de imagem não pode exceder 5MB");
      return;
    }
    setCreateLogoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setCreateLogoPreview(objectUrl);
  };

  const handleEditLogoFileChange = (file: File | null) => {
    if (!file) {
      setEditLogoFile(null);
      setEditLogoPreview(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error(
        "Por favor, selecione um ficheiro de imagem válido (PNG, JPG, SVG, WebP)",
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("O ficheiro de imagem não pode exceder 5MB");
      return;
    }
    setEditLogoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setEditLogoPreview(objectUrl);
  };

  const handleCreateModelFileChange = (file: File | null) => {
    if (!file) {
      setCreateModelFile(null);
      return;
    }
    const name = file.name.toLowerCase();
    if (
      !name.endsWith(".pt") &&
      !name.endsWith(".pth") &&
      !name.endsWith(".onnx")
    ) {
      toast.error("Ficheiro inválido. Selecione um ficheiro .pt");
      return;
    }
    setCreateModelFile(file);
  };

  const handleUploadModelFileChange = (file: File | null) => {
    if (!file) {
      setUploadModelFile(null);
      return;
    }
    const name = file.name.toLowerCase();
    if (
      !name.endsWith(".pt") &&
      !name.endsWith(".pth") &&
      !name.endsWith(".onnx")
    ) {
      toast.error("Ficheiro inválido. Selecione um ficheiro .pt");
      return;
    }
    setUploadModelFile(file);
  };

  const openUploadModalForServer = (srv: Servidor) => {
    setUploadServer(srv);
    setUploadModelFile(null);
    setUploadProgress(0);
    setUploadBytes({ loaded: 0, total: 0 });

    const modelos = srv.modelos || [];
    const latest = modelos.find((m) => m.is_latest) || modelos[0];
    if (latest && latest.version) {
      setUploadModelVersion(bumpSemver(latest.version, "patch"));
    } else {
      setUploadModelVersion("1.0.0");
    }
  };

  const openEditModalForServer = (srv: Servidor) => {
    setEditServer(srv);
    setEditName(srv.name);
    setEditIsActive(srv.ativo);
    setEditLogoFile(null);
    setEditLogoPreview(null);
    setEditLogoUrl(srv.logo_url || "");
    setEditUseUrl(
      Boolean(srv.logo_url && !srv.logo_url.startsWith("/uploads/")),
    );
  };

  async function handleCreateServerSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanId = createSlug.toLowerCase().trim();
    const cleanName = createName.trim();

    if (!cleanId || !cleanName) {
      toast.error("Preencha o Nome e o Slug ID do Servidor");
      return;
    }

    try {
      setCreateLoading(true);
      setCreateProgress(10);
      let finalLogoUrl: string | null = null;

      if (createLogoFile) {
        setCreateStepMessage("A processar e enviar imagem do servidor...");
        const logoRes = await uploadLogo(createLogoFile);
        finalLogoUrl = logoRes.url;
        setCreateProgress(30);
      } else if (createUseUrl && createLogoUrl.trim()) {
        finalLogoUrl = createLogoUrl.trim();
      }

      setCreateStepMessage("A registar perfil do servidor na base de dados...");
      await apiPost("/admin/servidores", {
        id: cleanId,
        name: cleanName,
        logo_url: finalLogoUrl,
        ativo: createIsActive,
      });
      setCreateProgress(60);

      if (createAttachModel && createModelFile && createModelVersion.trim()) {
        setCreateStepMessage(
          `A encriptar e enviar modelo neural v${createModelVersion.trim()}...`,
        );
        await uploadModelWithProgress(
          cleanId,
          createModelVersion.trim(),
          createModelFile,
          (pct) => {
            setCreateProgress(60 + Math.round(pct * 0.4));
          },
        );
      }

      setCreateProgress(100);
      toast.success(`Servidor "${cleanName}" criado com sucesso!`);
      setShowCreateModal(false);

      setCreateName("");
      setCreateSlug("");
      setCreateSlugTouched(false);
      setCreateLogoFile(null);
      setCreateLogoPreview(null);
      setCreateLogoUrl("");
      setCreateUseUrl(false);
      setCreateAttachModel(false);
      setCreateModelFile(null);
      setCreateModelVersion("1.0.0");
      setCreateProgress(0);
      setCreateStepMessage("");

      await loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao criar servidor");
    } finally {
      setCreateLoading(false);
    }
  }

  async function handleEditServerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editServer) return;

    try {
      setEditing(true);
      let finalLogoUrl = editServer.logo_url;

      if (editLogoFile) {
        const logoRes = await uploadLogo(editLogoFile);
        finalLogoUrl = logoRes.url;
      } else if (editUseUrl) {
        finalLogoUrl = editLogoUrl.trim() || null;
      }

      await apiPatch(`/admin/servidores/${editServer.id}`, {
        name: editName.trim(),
        logo_url: finalLogoUrl,
        ativo: editIsActive,
      });

      toast.success("Servidor atualizado com sucesso!");
      setEditServer(null);
      await loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar servidor");
    } finally {
      setEditing(false);
    }
  }

  async function handleToggleActive(srv: Servidor) {
    const newState = !srv.ativo;
    try {
      setServidores((prev) =>
        prev.map((s) => (s.id === srv.id ? { ...s, ativo: newState } : s)),
      );

      await apiPatch(`/admin/servidores/${srv.id}`, {
        ativo: newState,
      });

      toast.success(
        newState
          ? `Servidor "${srv.name}" ativado com sucesso!`
          : `Servidor "${srv.name}" desativado.`,
      );
    } catch (err: any) {
      toast.error(err.message || "Erro ao alterar estado do servidor");
      loadServidores();
    }
  }

  async function handleUploadModelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadServer || !uploadModelFile || !uploadModelVersion.trim()) {
      toast.error("Selecione o ficheiro .pt e defina a versão do modelo");
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(0);

      await uploadModelWithProgress(
        uploadServer.id,
        uploadModelVersion.trim(),
        uploadModelFile,
        (progress, loaded, total) => {
          setUploadProgress(progress);
          setUploadBytes({ loaded, total });
        },
      );

      toast.success(
        `Modelo v${uploadModelVersion.trim()} carregado e encriptado com sucesso!`,
      );
      setUploadServer(null);
      setUploadModelFile(null);
      setUploadModelVersion("1.0.0");
      await loadServidores();
    } catch (err: any) {
      toast.error("Erro no upload do modelo: " + err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteModelSubmit() {
    if (!deletingModel) return;
    try {
      setDeletingModelLoading(true);
      await apiDelete(
        `/admin/servidores/${deletingModel.serverId}/modelos/${deletingModel.modelId}`,
      );
      toast.success(`Modelo v${deletingModel.version} eliminado com sucesso!`);
      setDeletingModel(null);
      await loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao apagar modelo");
    } finally {
      setDeletingModelLoading(false);
    }
  }

  async function handleDeleteServerSubmit() {
    if (!deletingServer) return;
    try {
      setDeletingServerLoading(true);
      await apiDelete(
        `/admin/servidores/${deletingServer.id}?permanent=${deletingPermanent}`,
      );
      toast.success(
        deletingPermanent
          ? `Servidor "${deletingServer.name}" e os seus ficheiros foram removidos permanentemente.`
          : `Servidor "${deletingServer.name}" desativado.`,
      );
      setDeletingServer(null);
      setDeletingPermanent(false);
      await loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover servidor");
    } finally {
      setDeletingServerLoading(false);
    }
  }

  async function copySha256(hash: string) {
    const success = await copyToClipboard(hash);
    if (success) {
      setCopiedHash(hash);
      toast.success("Hash SHA-256 copiado para a área de transferência!");
      setTimeout(() => setCopiedHash(null), 2500);
    } else {
      toast.error("Não foi possível copiar o hash automaticamente");
    }
  }

  const filteredServidores = React.useMemo(() => {
    return servidores.filter((srv) => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchesName = srv.name.toLowerCase().includes(q);
        const matchesId = srv.id.toLowerCase().includes(q);
        if (!matchesName && !matchesId) return false;
      }

      const numModelos = srv.modelos?.length || 0;
      if (statusFilter === "ativos") return srv.ativo;
      if (statusFilter === "inativos") return !srv.ativo;
      if (statusFilter === "com_modelos") return numModelos > 0;
      if (statusFilter === "sem_modelos") return numModelos === 0;

      return true;
    });
  }, [servidores, searchQuery, statusFilter]);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ServerIcon className="size-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Servidores e Modelos
              </h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Configuração de servidores, upload de ícones e modelos.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadServidores(true)}
            className="gap-1.5 text-xs font-medium"
          >
            <RotateCwIcon
              className={`size-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Atualizar
          </Button>

          <Button
            size="sm"
            onPress={() => setShowCreateModal(true)}
            className="gap-1.5 text-xs font-semibold shadow-xs"
          >
            <PlusIcon className="size-4" />
            Novo Servidor
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 items-center gap-3 max-w-md">
          <div className="relative w-full">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Pesquisar por nome ou slug do servidor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 text-xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-muted/60 p-1 text-xs">
            {(
              [
                { id: "todos", label: "Todos" },
                { id: "ativos", label: "Ativos" },
                { id: "inativos", label: "Inativos" },
                { id: "com_modelos", label: "Com Modelos" },
                { id: "sem_modelos", label: "Sem Modelos" },
              ] as const
            ).map((filter) => (
              <button
                key={filter.id}
                onClick={() => setStatusFilter(filter.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === filter.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-xl border bg-card p-1">
            <button
              onClick={() => setViewMode("grid")}
              className={`flex size-7 items-center justify-center rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Visualização em Grade de Cartões"
            >
              <LayoutGridIcon className="size-3.5" />
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`flex size-7 items-center justify-center rounded-lg transition-colors ${
                viewMode === "table"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Visualização em Tabela"
            >
              <ListIcon className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {loading && servidores.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="h-24 bg-muted/40" />
              <CardContent className="h-40 bg-muted/20" />
            </Card>
          ))}
        </div>
      ) : filteredServidores.length === 0 ? (
        <Card className="border-dashed p-12 text-center">
          <div className="flex flex-col items-center gap-3">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground border">
              <ServerIcon className="size-7" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {searchQuery || statusFilter !== "todos"
                ? "Nenhum servidor corresponde aos filtros"
                : "Nenhum servidor configurado"}
            </h3>
            <p className="text-xs text-muted-foreground max-w-md">
              {searchQuery || statusFilter !== "todos"
                ? "Tente ajustar os termos de pesquisa ou limpar os filtros ativos para ver mais resultados."
                : "Registe o seu primeiro servidor GTA para associar os pesos neurais PyTorch (.pt) treinados."}
            </p>
            {searchQuery || statusFilter !== "todos" ? (
              <Button
                variant="outline"
                size="sm"
                onPress={() => {
                  setSearchQuery("");
                  setStatusFilter("todos");
                }}
                className="mt-2 text-xs"
              >
                Limpar Filtros
              </Button>
            ) : (
              <Button
                size="sm"
                onPress={() => setShowCreateModal(true)}
                className="gap-1.5 mt-2 text-xs font-semibold"
              >
                <PlusIcon className="size-4" /> Criar Primeiro Servidor
              </Button>
            )}
          </div>
        </Card>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {filteredServidores.map((srv) => {
            const modelos = srv.modelos || [];
            const latestModel = modelos.find((m) => m.is_latest) || modelos[0];
            const resolvedLogo = resolveImageUrl(srv.logo_url);

            return (
              <Card
                key={srv.id}
                className={`group flex flex-col justify-between transition-all duration-200 hover:shadow-md ${
                  srv.ativo
                    ? "hover:border-primary/50"
                    : "opacity-85 border-muted/80"
                }`}
              >
                <div>
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary border shadow-xs overflow-hidden">
                        {resolvedLogo ? (
                          <img
                            src={resolvedLogo}
                            alt={srv.name}
                            className="size-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display =
                                "none";
                            }}
                          />
                        ) : (
                          <span className="font-mono font-bold text-base text-foreground">
                            {srv.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base font-semibold truncate text-foreground">
                            {srv.name}
                          </CardTitle>
                        </div>
                        <CardDescription className="font-mono text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                          <span className="rounded bg-muted/60 px-1.5 py-0.5 text-foreground font-mono text-[11px] border">
                            {srv.id}
                          </span>
                        </CardDescription>
                      </div>
                    </div>
                    <CardAction className="flex items-center gap-2">
                      <button
                        onClick={() => handleToggleActive(srv)}
                        title={
                          srv.ativo
                            ? "Clique para desativar"
                            : "Clique para ativar"
                        }
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                          srv.ativo
                            ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 hover:bg-emerald-500/20"
                            : "border-muted text-muted-foreground bg-muted/40 hover:bg-muted"
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${
                            srv.ativo
                              ? "bg-emerald-500"
                              : "bg-muted-foreground"
                          }`}
                        />
                        {srv.ativo ? "Ativo" : "Inativo"}
                      </button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onPress={() => openOcrModalForServer(srv)}
                        className="text-muted-foreground hover:text-primary rounded-lg"
                        title="Configurar OCR e Crop do Servidor"
                      >
                        <SlidersHorizontalIcon className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onPress={() => openEditModalForServer(srv)}
                        className="text-muted-foreground hover:text-foreground rounded-lg"
                        title="Editar Perfil do Servidor"
                      >
                        <PencilIcon className="size-3.5" />
                      </Button>
                    </CardAction>
                  </CardHeader>

                  <CardContent className="space-y-3 pt-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider font-mono">
                        <span>Modelos ({modelos.length})</span>
                      </div>
                      <Button
                        variant="outline"
                        size="xs"
                        onPress={() => openUploadModalForServer(srv)}
                        className="gap-1 text-xs text-primary border-primary/30 hover:bg-primary/5 font-medium"
                      >
                        <UploadIcon className="size-3" /> Upload Modelo
                      </Button>
                    </div>

                    {modelos.length === 0 ? (
                      <div
                        onClick={() => openUploadModalForServer(srv)}
                        className="group/drop flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 p-5 text-center transition-colors hover:border-primary/60 hover:bg-primary/5 cursor-pointer"
                      >
                        <FileUpIcon className="size-6 text-muted-foreground group-hover/drop:text-primary transition-colors mb-1.5" />
                        <span className="text-xs font-medium text-foreground">
                          Nenhum modelo associado
                        </span>
                        <span className="text-[11px] text-muted-foreground mt-0.5">
                          Clique ou arraste o ficheiro (.onnx ou .pt) para carregar a
                          versão inicial.
                        </span>
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60 rounded-xl border bg-muted/20 overflow-hidden">
                        {modelos.map((mod) => (
                          <div
                            key={mod.id}
                            className="flex items-center justify-between p-3 text-xs transition-colors hover:bg-muted/40"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"></div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 font-mono">
                                  <span className="font-bold text-foreground">
                                    v{mod.version}
                                  </span>
                                  {mod.is_latest && (
                                    <Badge
                                      variant="outline"
                                      className="font-mono text-[9px] px-1.5 py-0 border-emerald-500/40 text-emerald-500 bg-emerald-500/10 font-bold"
                                    >
                                      LATEST
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono mt-0.5 flex items-center gap-2 truncate">
                                  <span>
                                    {(mod.size_bytes / (1024 * 1024)).toFixed(
                                      2,
                                    )}{" "}
                                    MB
                                  </span>
                                  <span>•</span>
                                  <span>
                                    {new Date(mod.criado_em).toLocaleDateString(
                                      "pt-PT",
                                    )}
                                  </span>
                                  {mod.sha256 && (
                                    <>
                                      <span>•</span>
                                      <span
                                        className="truncate max-w-[80px]"
                                        title={mod.sha256}
                                      >
                                        {mod.sha256.slice(0, 8)}...
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {mod.sha256 && (
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  onPress={() => copySha256(mod.sha256!)}
                                  className="text-muted-foreground hover:text-foreground rounded-md"
                                  title="Copiar Hash SHA-256"
                                >
                                  {copiedHash === mod.sha256 ? (
                                    <CheckIcon className="size-3 text-emerald-500" />
                                  ) : (
                                    <CopyIcon className="size-3" />
                                  )}
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onPress={() =>
                                  handleDownloadModel(
                                    srv.id,
                                    mod.id,
                                    srv.name || srv.id,
                                    mod.version,
                                  )
                                }
                                className="text-muted-foreground hover:text-primary rounded-md"
                                title="Descarregar Modelo Desencriptado (.onnx / .pt)"
                                isDisabled={downloadingModelId === mod.id}
                              >
                                {downloadingModelId === mod.id ? (
                                  <RotateCwIcon className="size-3.5 animate-spin text-primary" />
                                ) : (
                                  <DownloadIcon className="size-3.5" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onPress={() =>
                                  setDeletingModel({
                                    serverId: srv.id,
                                    modelId: mod.id,
                                    version: mod.version,
                                  })
                                }
                                className="text-muted-foreground hover:text-destructive rounded-md"
                                title="Apagar Versão do Modelo"
                              >
                                <Trash2Icon className="size-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </div>
                <CardFooter className="border-t py-3 text-xs text-muted-foreground justify-between">
                  <div className="flex items-center gap-2">
                    {latestModel && (
                      <span className="font-mono text-[11px] text-foreground font-medium">
                        Ativo: v{latestModel.version}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onPress={() => setDeletingServer(srv)}
                      className="text-muted-foreground hover:text-destructive rounded-md ml-1"
                      title="Eliminar Servidor"
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card shadow-xs backdrop-blur-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[280px]">Servidor</TableHead>
                <TableHead>Slug ID</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Versão Ativa</TableHead>
                <TableHead>Total Modelos</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredServidores.map((srv) => {
                const modelos = srv.modelos || [];
                const latest = modelos.find((m) => m.is_latest) || modelos[0];
                const resolvedLogo = resolveImageUrl(srv.logo_url);
                return (
                  <TableRow key={srv.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary border overflow-hidden">
                          {resolvedLogo ? (
                            <img
                              src={resolvedLogo}
                              alt={srv.name}
                              className="size-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display =
                                  "none";
                              }}
                            />
                          ) : (
                            <span className="font-mono font-bold text-xs">
                              {srv.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <span className="font-semibold text-foreground text-sm">
                          {srv.name}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs text-muted-foreground">
                        {srv.id}
                      </span>
                    </TableCell>
                    <TableCell>
                      <button
                        onClick={() => handleToggleActive(srv)}
                        className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${
                          srv.ativo
                            ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400"
                            : "border-muted text-muted-foreground bg-muted/40"
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${srv.ativo ? "bg-emerald-500" : "bg-muted-foreground"}`}
                        />
                        {srv.ativo ? "Ativo" : "Inativo"}
                      </button>
                    </TableCell>
                    <TableCell>
                      {latest ? (
                        <Badge
                          variant="outline"
                          className="font-mono text-xs border-primary/30 text-primary font-bold"
                        >
                          v{latest.version}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">
                          Sem modelo
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs text-foreground">
                        {modelos.length}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {latest && (
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onPress={() =>
                              handleDownloadModel(
                                srv.id,
                                latest.id,
                                srv.name || srv.id,
                                latest.version,
                              )
                            }
                            className="text-muted-foreground hover:text-primary"
                            title={`Descarregar modelo mais recente (v${latest.version})`}
                            isDisabled={downloadingModelId === latest.id}
                          >
                            {downloadingModelId === latest.id ? (
                              <RotateCwIcon className="size-3.5 animate-spin text-primary" />
                            ) : (
                              <DownloadIcon className="size-3.5" />
                            )}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="xs"
                          onPress={() => openUploadModalForServer(srv)}
                          className="gap-1 text-xs text-primary"
                        >
                          <UploadIcon className="size-3" /> Modelo
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onPress={() => openOcrModalForServer(srv)}
                          className="text-muted-foreground hover:text-primary"
                          title="Configuração OCR"
                        >
                          <SlidersHorizontalIcon className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onPress={() => openEditModalForServer(srv)}
                          className="text-muted-foreground hover:text-foreground"
                          title="Editar"
                        >
                          <PencilIcon className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onPress={() => setDeletingServer(srv)}
                          className="text-muted-foreground hover:text-destructive"
                          title="Eliminar"
                        >
                          <Trash2Icon className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog isOpen={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SparklesIcon className="size-5 text-primary" />
            Adicionar Novo Servidor GTA
          </DialogTitle>
          <DialogDescription>
            Configure a identidade visual do servidor e anexe opcionalmente o
            modelo neural (.pt) correspondente.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreateServerSubmit} className="space-y-4 pt-1">
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground flex items-center justify-between">
                <span>Foto / Logótipo do Servidor</span>
                <button
                  type="button"
                  onClick={() => {
                    setCreateUseUrl(!createUseUrl);
                    setCreateLogoFile(null);
                    setCreateLogoPreview(null);
                  }}
                  className="text-[11px] text-primary hover:underline font-normal"
                >
                  {createUseUrl
                    ? "Enviar ficheiro de imagem"
                    : "Inserir URL externa"}
                </button>
              </label>
              {createUseUrl ? (
                <Input
                  placeholder="https://exemplo.com/logo.png"
                  value={createLogoUrl}
                  onChange={(e) => setCreateLogoUrl(e.target.value)}
                  className="text-xs"
                />
              ) : (
                <div className="flex items-center gap-3.5">
                  <div className="relative flex size-16 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed bg-muted/30 overflow-hidden group">
                    {createLogoPreview ? (
                      <>
                        <img
                          src={createLogoPreview}
                          alt="Pré-visualização"
                          className="size-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleLogoFileChange(null)}
                          className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity text-white"
                          title="Remover foto"
                        >
                          <XIcon className="size-4" />
                        </button>
                      </>
                    ) : (
                      <ImageIcon className="size-6 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border bg-secondary/80 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary transition-colors">
                      <UploadIcon className="size-3.5 text-primary" />
                      <span>
                        {createLogoFile
                          ? "Trocar Imagem"
                          : "Escolher Foto / Ícone"}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) =>
                          handleLogoFileChange(e.target.files?.[0] || null)
                        }
                        className="sr-only"
                      />
                    </label>
                    <p className="text-[11px] text-muted-foreground">
                      PNG, JPG, WebP ou SVG (máx. 5MB).
                    </p>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                Nome do Servidor <span className="text-destructive">*</span>
              </label>
              <Input
                required
                placeholder="ex: Fearless Roleplay"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground">
                  Slug ID do Servidor{" "}
                  <span className="text-destructive">*</span>
                </label>
                <span className="text-[10px] text-muted-foreground font-mono">
                  Identificador único
                </span>
              </div>
              <Input
                required
                placeholder="ex: fearless"
                value={createSlug}
                onChange={(e) => {
                  setCreateSlugTouched(true);
                  setCreateSlug(e.target.value.toLowerCase());
                }}
                className="font-mono text-xs"
              />
              <p className="text-[11px] text-muted-foreground">
                Usado pelo bot e pela API:{" "}
                <code className="font-mono">
                  /models/{createSlug || "slug"}
                </code>
              </p>
            </div>
            <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-3">
              <div>
                <span className="text-xs font-semibold text-foreground">
                  Estado do Servidor
                </span>
                <p className="text-[11px] text-muted-foreground">
                  Servidores ativos ficam visíveis para os clientes no menu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateIsActive(!createIsActive)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${createIsActive ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400" : "border-muted text-muted-foreground bg-muted/40"}`}
              >
                <span
                  className={`size-1.5 rounded-full ${createIsActive ? "bg-emerald-500" : "bg-muted-foreground"}`}
                />
                {createIsActive ? "Ativo" : "Inativo"}
              </button>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CpuIcon className="size-4 text-primary" />
                <span className="text-xs font-semibold text-foreground">
                  Anexar Modelo .pt
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCreateAttachModel(!createAttachModel)}
                className={`text-xs font-medium px-2.5 py-0.5 rounded-md border transition-colors ${createAttachModel ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 text-muted-foreground border-border hover:text-foreground"}`}
              >
                {createAttachModel ? "Anexado" : "Opcional"}
              </button>
            </div>
            {createAttachModel && (
              <div className="space-y-3 pt-1 border-t border-border/60">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Versão do Modelo
                  </label>
                  <Input
                    required={createAttachModel}
                    placeholder="1.0.0"
                    value={createModelVersion}
                    onChange={(e) => setCreateModelVersion(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Ficheiro (.onnx / .pt)
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-3 text-xs text-primary font-medium hover:bg-primary/10 cursor-pointer transition-colors">
                      <UploadIcon className="size-4" />
                      <span>
                        {createModelFile
                          ? `${createModelFile.name} (${(createModelFile.size / (1024 * 1024)).toFixed(2)} MB)`
                          : "Selecionar ficheiro (.onnx ou .pt)"}
                      </span>
                      <input
                        type="file"
                        accept=".pt,.pth,.onnx"
                        required={createAttachModel}
                        onChange={(e) =>
                          handleCreateModelFileChange(
                            e.target.files?.[0] || null,
                          )
                        }
                        className="sr-only"
                      />
                    </label>
                    {createModelFile && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onPress={() => setCreateModelFile(null)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <XIcon className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
          {createLoading && (
            <div className="space-y-1.5 rounded-xl border bg-muted/20 p-3">
              <div className="flex justify-between text-xs font-medium text-foreground">
                <span className="truncate">
                  {createStepMessage || "A processar..."}
                </span>
                <span className="font-mono">{createProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full bg-primary transition-all duration-300 rounded-full"
                  style={{ width: `${createProgress}%` }}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setShowCreateModal(false)}
              isDisabled={createLoading}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={
                createLoading ||
                !createName.trim() ||
                !createSlug.trim() ||
                (createAttachModel && !createModelFile)
              }
              className="font-semibold"
            >
              {createLoading ? "A criar..." : "Publicar Servidor"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog
        isOpen={Boolean(uploadServer)}
        onOpenChange={(open) => !open && !uploading && setUploadServer(null)}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CpuIcon className="size-5 text-primary" />
            Upload de Modelo
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleUploadModelSubmit} className="space-y-4 pt-1">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">
                Versão do Modelo <span className="text-destructive">*</span>
              </label>
              <span className="text-[10px] text-muted-foreground font-mono">
                ex: 1.0.0, 1.1.0
              </span>
            </div>
            <Input
              required
              placeholder="1.0.0"
              value={uploadModelVersion}
              onChange={(e) => setUploadModelVersion(e.target.value)}
              className="font-mono text-xs"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground mr-1">
                Sugestões:
              </span>
              <button
                type="button"
                onClick={() =>
                  setUploadModelVersion((v) =>
                    bumpSemver(v || "1.0.0", "patch"),
                  )
                }
                className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted cursor-pointer"
              >
                +0.0.1 (Patch)
              </button>
              <button
                type="button"
                onClick={() =>
                  setUploadModelVersion((v) =>
                    bumpSemver(v || "1.0.0", "minor"),
                  )
                }
                className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted cursor-pointer"
              >
                +0.1.0 (Minor)
              </button>
              <button
                type="button"
                onClick={() =>
                  setUploadModelVersion((v) =>
                    bumpSemver(v || "1.0.0", "major"),
                  )
                }
                className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted cursor-pointer"
              >
                +1.0.0 (Major)
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Ficheiro .pt <span className="text-destructive">*</span>
            </label>
            <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 p-6 text-center cursor-pointer transition-all hover:bg-primary/10 hover:border-primary">
              <FileUpIcon className="size-8 text-primary" />
              <div>
                <span className="text-xs font-semibold text-foreground">
                  {uploadModelFile
                    ? uploadModelFile.name
                    : "Clique para procurar ou arraste o ficheiro (.onnx ou .pt) aqui"}
                </span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {uploadModelFile
                    ? `Tamanho: ${(uploadModelFile.size / (1024 * 1024)).toFixed(2)} MB`
                    : "Formatos suportados: .onnx (recomendado), .pt, .pth (máx. 500MB)"}
                </p>
              </div>
              <input
                type="file"
                accept=".pt,.pth,.onnx"
                required
                onChange={(e) =>
                  handleUploadModelFileChange(e.target.files?.[0] || null)
                }
                className="sr-only"
              />
            </label>
          </div>
          {uploading && (
            <div className="space-y-2 rounded-xl border bg-muted/20 p-3.5">
              <div className="flex justify-between text-xs font-medium text-foreground">
                <span className="flex items-center gap-1.5">
                  <RotateCwIcon className="size-3.5 animate-spin text-primary" />
                  A encriptar e transferir para o servidor...
                </span>
                <span className="font-mono font-bold">{uploadProgress}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full bg-primary transition-all duration-200 rounded-full"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              {uploadBytes.total > 0 && (
                <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                  <span>
                    {(uploadBytes.loaded / (1024 * 1024)).toFixed(2)} MB /{" "}
                    {(uploadBytes.total / (1024 * 1024)).toFixed(2)} MB
                  </span>
                  <span>AES-256 Storage Engine</span>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setUploadServer(null)}
              isDisabled={uploading}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={
                uploading || !uploadModelFile || !uploadModelVersion.trim()
              }
              className="font-semibold"
            >
              {uploading
                ? "A encriptar e enviar..."
                : "Iniciar Upload do Modelo"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog
        isOpen={Boolean(editServer)}
        onOpenChange={(open) => !open && !editing && setEditServer(null)}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PencilIcon className="size-5 text-primary" />
            Editar Servidor - {editServer?.name}
          </DialogTitle>
          <DialogDescription>
            Atualize o nome de exibição, a imagem do logótipo ou o estado de
            ativação.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleEditServerSubmit} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground flex items-center justify-between">
              <span>Foto / Logótipo</span>
              <button
                type="button"
                onClick={() => {
                  setEditUseUrl(!editUseUrl);
                  setEditLogoFile(null);
                  setEditLogoPreview(null);
                }}
                className="text-[11px] text-primary hover:underline font-normal"
              >
                {editUseUrl
                  ? "Enviar ficheiro de imagem"
                  : "Inserir URL externa"}
              </button>
            </label>
            {editUseUrl ? (
              <Input
                placeholder="https://exemplo.com/logo.png"
                value={editLogoUrl}
                onChange={(e) => setEditLogoUrl(e.target.value)}
                className="text-xs"
              />
            ) : (
              <div className="flex items-center gap-3.5">
                <div className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed bg-muted/30 overflow-hidden">
                  {editLogoPreview ? (
                    <img
                      src={editLogoPreview}
                      alt="Pré-visualização"
                      className="size-full object-cover"
                    />
                  ) : editServer?.logo_url ? (
                    <img
                      src={resolveImageUrl(editServer.logo_url) || ""}
                      alt={editServer.name}
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="size-6 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1 space-y-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border bg-secondary/80 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary transition-colors">
                    <UploadIcon className="size-3.5 text-primary" />
                    <span>
                      {editLogoFile
                        ? "Trocar Ficheiro"
                        : "Upload de Novo Logótipo"}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) =>
                        handleEditLogoFileChange(e.target.files?.[0] || null)
                      }
                      className="sr-only"
                    />
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    PNG, JPG, WebP ou SVG (máx. 5MB).
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Nome de Exibição <span className="text-destructive">*</span>
            </label>
            <Input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Slug ID
            </label>
            <Input
              disabled
              value={editServer?.id || ""}
              className="font-mono text-xs bg-muted/40 cursor-not-allowed"
            />
          </div>
          <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-3">
            <div>
              <span className="text-xs font-semibold text-foreground">
                Estado Operacional
              </span>
              <p className="text-[11px] text-muted-foreground">
                Controla a visibilidade do servidor para utilizadores finais.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditIsActive(!editIsActive)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${editIsActive ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400" : "border-muted text-muted-foreground bg-muted/40"}`}
            >
              <span
                className={`size-1.5 rounded-full ${editIsActive ? "bg-emerald-500" : "bg-muted-foreground"}`}
              />
              {editIsActive ? "Ativo" : "Inativo"}
            </button>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setEditServer(null)}
              isDisabled={editing}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={editing || !editName.trim()}
              className="font-semibold"
            >
              {editing ? "A guardar..." : "Guardar Alterações"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog
        isOpen={Boolean(deletingModel)}
        onOpenChange={(open) =>
          !open && !deletingModelLoading && setDeletingModel(null)
        }
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Trash2Icon className="size-5" />
            Apagar Versão v{deletingModel?.version}
          </DialogTitle>
          <DialogDescription>
            Tem a certeza que deseja eliminar permanentemente esta versão do
            modelo neural? O ficheiro encriptado em disco será removido.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setDeletingModel(null)}
            isDisabled={deletingModelLoading}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={deletingModelLoading}
            onPress={handleDeleteModelSubmit}
            className="font-semibold"
          >
            {deletingModelLoading ? "A apagar..." : "Sim, Apagar Modelo"}
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog
        isOpen={Boolean(deletingServer)}
        onOpenChange={(open) =>
          !open && !deletingServerLoading && setDeletingServer(null)
        }
      >
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <AlertTriangleIcon className="size-5" />
            Remover Servidor: {deletingServer?.name}
          </DialogTitle>
          <DialogDescription>
            Escolha se deseja desativar o servidor ou remover permanentemente o
            perfil e todos os modelos encriptados associados.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <label className="flex items-start gap-3 rounded-xl border p-3 cursor-pointer hover:bg-muted/20">
            <input
              type="checkbox"
              checked={deletingPermanent}
              onChange={(e) => setDeletingPermanent(e.target.checked)}
              className="mt-0.5"
            />
            <div className="text-xs">
              <strong className="text-destructive font-semibold">
                Eliminação Permanente e Irreversível
              </strong>
              <p className="text-muted-foreground text-[11px] mt-0.5">
                Apaga o servidor da base de dados e exclui permanentemente todos
                os ficheiros de pesos (.pt/.enc) do volume de armazenamento.
              </p>
            </div>
          </label>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setDeletingServer(null)}
            isDisabled={deletingServerLoading}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={deletingServerLoading}
            onPress={handleDeleteServerSubmit}
            className="font-semibold"
          >
            {deletingServerLoading
              ? "A processar..."
              : deletingPermanent
                ? "Eliminar Permanentemente"
                : "Desativar Servidor"}
          </Button>
        </DialogFooter>
      </Dialog>
      <Dialog
        isOpen={Boolean(ocrServer)}
        onOpenChange={(open) => !open && !ocrSaving && setOcrServer(null)}
      >
        <form onSubmit={handleSaveOcrConfig}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SlidersHorizontalIcon className="size-5 text-primary" />
              Configuração OCR • {ocrServer?.name}
            </DialogTitle>
            <DialogDescription>
              Ajuste as coordenadas relativas de corte (0.00 a 1.00) e os parâmetros de leitura ótica para a contagem de ações restantes deste servidor.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* Secção 1: Área de Recorte (Crop Relativo) */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
                  Área de Corte Relativo (0.0 - 1.0)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-[11px] text-primary h-6 px-2"
                  onPress={applyAtlanticPreset}
                >
                  <RotateCwIcon className="size-3 mr-1" />
                  Repor Defaults
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Topo (Top)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={ocrCropTop}
                    onChange={(e) => setOcrCropTop(parseFloat(e.target.value) || 0)}
                    className="font-mono text-xs h-8"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Fundo (Bottom)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={ocrCropBottom}
                    onChange={(e) => setOcrCropBottom(parseFloat(e.target.value) || 0)}
                    className="font-mono text-xs h-8"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Esquerda (Left)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={ocrCropLeft}
                    onChange={(e) => setOcrCropLeft(parseFloat(e.target.value) || 0)}
                    className="font-mono text-xs h-8"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Direita (Right)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={ocrCropRight}
                    onChange={(e) => setOcrCropRight(parseFloat(e.target.value) || 0)}
                    className="font-mono text-xs h-8"
                    required
                  />
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Exemplo: Top=0.94 e Bottom=1.00 seleciona os 6% inferiores do ecrã (onde surgem os avisos e contadores).
              </p>
            </div>

            {/* Secção 2: Pré-processamento e Filtros */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
                Pré-processamento de Imagem
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Fator de Escala (Upscale)
                  </label>
                  <Input
                    type="number"
                    min="1"
                    max="4"
                    value={ocrUpscale}
                    onChange={(e) => setOcrUpscale(parseInt(e.target.value, 10) || 1)}
                    className="font-mono text-xs h-8"
                  />
                  <p className="text-[10px] text-muted-foreground">1x (recomendado para poupar CPU) ou 2x para fontes pequenas.</p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    Limiar Binarização (Threshold)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="255"
                    disabled={!ocrUseThreshold}
                    value={ocrThreshold}
                    onChange={(e) => setOcrThreshold(parseInt(e.target.value, 10) || 150)}
                    className="font-mono text-xs h-8"
                  />
                  <p className="text-[10px] text-muted-foreground">Valor de corte entre 0 e 255 (padrão 150).</p>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1 border-t border-border/40">
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocrUseThreshold}
                    onChange={(e) => setOcrUseThreshold(e.target.checked)}
                    className="rounded border-border size-4"
                  />
                  <span>Aplicar Limiar Binarizado (Threshold)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ocrInvert}
                    onChange={(e) => setOcrInvert(e.target.checked)}
                    className="rounded border-border size-4"
                  />
                  <span>Inverter Cores (Preto &harr; Branco)</span>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setOcrServer(null)}
              isDisabled={ocrSaving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={ocrSaving}
              className="font-semibold"
            >
              {ocrSaving ? "A guardar..." : "Guardar Configuração OCR"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
}
