"use client";

import * as React from "react";
import { apiGet, apiPost, apiDelete, getApiUrl } from "@/lib/api";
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
  ServerIcon,
  PlusIcon,
  UploadIcon,
  Trash2Icon,
  CpuIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  FileCodeIcon,
  CheckCircle2Icon,
  CalendarIcon,
  HardDriveIcon,
  AlertTriangleIcon,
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

interface Servidor {
  id: string;
  name: string;
  logo_url: string | null;
  ativo: boolean;
  modelos: Modelo[] | null;
}

export default function ServidoresPage() {
  const [servidores, setServidores] = React.useState<Servidor[]>([]);
  const [loading, setLoading] = React.useState(true);

  // Modal Novo Servidor
  const [showServerModal, setShowServerModal] = React.useState(false);
  const [serverId, setServerId] = React.useState("");
  const [serverName, setServerName] = React.useState("");
  const [logoUrl, setLogoUrl] = React.useState("");
  const [creatingServer, setCreatingServer] = React.useState(false);

  // Modal Upload Modelo
  const [uploadServerId, setUploadServerId] = React.useState<string | null>(null);
  const [modelVersion, setModelVersion] = React.useState("1.0.0");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);

  // Modal Delete Model
  const [deletingModel, setDeletingModel] = React.useState<{
    serverId: string;
    modelId: string;
    version: string;
  } | null>(null);
  const [deleting, setDeleting] = React.useState(false);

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

  // Handle Create Server
  async function handleCreateServer(e: React.FormEvent) {
    e.preventDefault();
    if (!serverId.trim() || !serverName.trim()) {
      toast.error("Preencha o ID e o Nome do Servidor");
      return;
    }

    try {
      setCreatingServer(true);
      await apiPost("/admin/servidores", {
        id: serverId.toLowerCase().trim(),
        name: serverName.trim(),
        logo_url: logoUrl.trim() || null,
      });

      toast.success("Servidor registado com sucesso!");
      setShowServerModal(false);
      setServerId("");
      setServerName("");
      setLogoUrl("");
      loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao criar servidor");
    } finally {
      setCreatingServer(false);
    }
  }

  // Handle Upload Model
  async function handleUploadModel(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadServerId || !selectedFile || !modelVersion.trim()) {
      toast.error("Selecione o ficheiro .pt e defina a versão");
      return;
    }

    try {
      setUploading(true);
      const API_URL = getApiUrl();
      const buffer = await selectedFile.arrayBuffer();

      const res = await fetch(
        `${API_URL}/admin/servidores/${uploadServerId}/modelos/upload?version=${encodeURIComponent(
          modelVersion.trim()
        )}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
          },
          body: buffer,
        }
      );

      if (!res.ok) {
        throw new Error(await res.text());
      }

      toast.success("Modelo PyTorch encriptado e carregado com sucesso!");
      setUploadServerId(null);
      setSelectedFile(null);
      setModelVersion("1.0.0");
      loadServidores();
    } catch (err: any) {
      toast.error("Erro no upload do modelo: " + err.message);
    } finally {
      setUploading(false);
    }
  }

  // Handle Delete Model
  async function handleDeleteModelSubmit() {
    if (!deletingModel) return;
    try {
      setDeleting(true);
      await apiDelete(
        `/admin/servidores/${deletingModel.serverId}/modelos/${deletingModel.modelId}`
      );
      toast.success(`Modelo v${deletingModel.version} eliminado com sucesso!`);
      setDeletingModel(null);
      loadServidores();
    } catch (err: any) {
      toast.error(err.message || "Erro ao apagar modelo");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Servidores GTA & Modelos AI
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure servidores suportados e faça a gestão dos modelos encriptados (.pt).
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onPress={() => loadServidores(true)}
            className="gap-1.5 text-xs"
          >
            <RotateCwIcon className="size-3.5" />
            Atualizar
          </Button>
          <Button
            size="sm"
            onPress={() => setShowServerModal(true)}
            className="gap-1.5 text-xs font-semibold shadow-xs"
          >
            <PlusIcon className="size-4" />
            Novo Servidor
          </Button>
        </div>
      </div>

      {/* Grid of Servers */}
      {loading && servidores.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="h-24 bg-muted/40" />
              <CardContent className="h-32 bg-muted/20" />
            </Card>
          ))}
        </div>
      ) : servidores.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="flex flex-col items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <ServerIcon className="size-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              Nenhum servidor registado
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              Crie o primeiro servidor para associar modelos neurais treinados (.pt).
            </p>
            <Button
              size="sm"
              onPress={() => setShowServerModal(true)}
              className="gap-1.5 mt-2"
            >
              <PlusIcon className="size-4" /> Criar Servidor
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {servidores.map((srv) => {
            const modelos = srv.modelos || [];
            const latestModel = modelos.find((m) => m.is_latest) || modelos[0];

            return (
              <Card key={srv.id} className="group hover:border-primary/40 transition-colors flex flex-col justify-between">
                <div>
                  <CardHeader>
                    <div className="flex items-center gap-3.5">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-secondary border text-foreground font-mono font-bold text-base shadow-xs">
                        {srv.logo_url ? (
                          <img
                            src={srv.logo_url}
                            alt={srv.name}
                            className="size-full rounded-2xl object-cover"
                          />
                        ) : (
                          srv.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="text-base font-semibold truncate flex items-center gap-2">
                          {srv.name}
                        </CardTitle>
                        <CardDescription className="font-mono text-xs text-muted-foreground">
                          ID: {srv.id}
                        </CardDescription>
                      </div>
                    </div>

                    <CardAction>
                      <Badge
                        variant="outline"
                        className="gap-1 text-xs border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400 font-medium"
                      >
                        <span className="relative flex size-1.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500"></span>
                        </span>
                        Ativo
                      </Badge>
                    </CardAction>
                  </CardHeader>

                  <CardContent className="space-y-4 pt-2">
                    {/* Models header */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider font-mono">
                        Modelos Treinados ({modelos.length})
                      </span>
                      <Button
                        variant="outline"
                        size="xs"
                        onPress={() => {
                          setUploadServerId(srv.id);
                          setModelVersion("1.0.0");
                          setSelectedFile(null);
                        }}
                        className="gap-1.5 text-xs text-primary border-primary/30 hover:bg-primary/5"
                      >
                        <UploadIcon className="size-3" /> Upload .pt
                      </Button>
                    </div>

                    {/* Models list */}
                    {modelos.length === 0 ? (
                      <div className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                        Nenhum modelo associado a este servidor.
                      </div>
                    ) : (
                      <div className="divide-y divide-border/60 rounded-xl border bg-muted/20 overflow-hidden">
                        {modelos.map((mod) => (
                          <div
                            key={mod.id}
                            className="flex items-center justify-between p-3 text-xs transition-colors hover:bg-muted/40"
                          >
                            <div className="flex items-center gap-3">
                              <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <CpuIcon className="size-3.5" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2 font-mono">
                                  <span className="font-bold text-foreground">
                                    v{mod.version}
                                  </span>
                                  {mod.is_latest && (
                                    <Badge
                                      variant="outline"
                                      className="font-mono text-[9px] px-1.5 py-0 border-emerald-500/40 text-emerald-500 bg-emerald-500/10"
                                    >
                                      LATEST
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                  {(mod.size_bytes / (1024 * 1024)).toFixed(2)} MB •{" "}
                                  {new Date(mod.criado_em).toLocaleDateString("pt-PT")}
                                </div>
                              </div>
                            </div>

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
                              title="Apagar Modelo"
                            >
                              <Trash2Icon className="size-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </div>

                <CardFooter className="border-t py-3 text-xs text-muted-foreground justify-between">
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <ShieldCheckIcon className="size-3.5 text-emerald-500" />
                    <span>AES-256 Storage Encriptado</span>
                  </div>
                  {latestModel && (
                    <span className="font-mono text-[11px] text-foreground font-medium">
                      Ativo: v{latestModel.version}
                    </span>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal: Novo Servidor */}
      <Dialog isOpen={showServerModal} onOpenChange={setShowServerModal}>
        <DialogHeader>
          <DialogTitle>Adicionar Novo Servidor GTA</DialogTitle>
          <DialogDescription>
            Registe um novo perfil de servidor para associar modelos neurais específicos.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCreateServer} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Slug ID <span className="text-destructive">*</span>
            </label>
            <Input
              required
              placeholder="ex: fearless"
              value={serverId}
              onChange={(e) => setServerId(e.target.value)}
              className="font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Identificador único sem espaços (ex: fearless, bahamas, space).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Nome Exibido <span className="text-destructive">*</span>
            </label>
            <Input
              required
              placeholder="ex: Fearless Roleplay"
              value={serverName}
              onChange={(e) => setServerName(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              URL do Logótipo (Opcional)
            </label>
            <Input
              placeholder="https://exemplo.com/logo.png"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              className="text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setShowServerModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={creatingServer || !serverId.trim() || !serverName.trim()}
              className="font-semibold"
            >
              {creatingServer ? "A criar..." : "Criar Servidor"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Modal: Upload de Modelo .pt */}
      <Dialog isOpen={!!uploadServerId} onOpenChange={(open) => !open && setUploadServerId(null)}>
        <DialogHeader>
          <DialogTitle>Upload de Modelo PyTorch (.pt)</DialogTitle>
          <DialogDescription>
            O ficheiro .pt será encriptado com AES-256 no backend e distribuído em RAM para os clientes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleUploadModel} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Versão (SemVer) <span className="text-destructive">*</span>
            </label>
            <Input
              required
              placeholder="1.0.0"
              value={modelVersion}
              onChange={(e) => setModelVersion(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">
              Ficheiro de Pesos (.pt) <span className="text-destructive">*</span>
            </label>
            <input
              type="file"
              accept=".pt"
              required
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-secondary file:text-foreground hover:file:bg-muted cursor-pointer"
            />
            {selectedFile && (
              <p className="text-[11px] text-muted-foreground font-mono">
                Tamanho: {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => setUploadServerId(null)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              isDisabled={uploading || !selectedFile || !modelVersion.trim()}
              className="font-semibold"
            >
              {uploading ? "A encriptar e enviar..." : "Iniciar Upload"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Modal: Confirmar Eliminação de Modelo */}
      <Dialog isOpen={!!deletingModel} onOpenChange={(open) => !open && setDeletingModel(null)}>
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Trash2Icon className="size-5" />
            Apagar Modelo v{deletingModel?.version}
          </DialogTitle>
          <DialogDescription>
            Tem a certeza que deseja eliminar permanentemente esta versão do modelo? O ficheiro encriptado em disco será removido.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setDeletingModel(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            isDisabled={deleting}
            onPress={handleDeleteModelSubmit}
            className="font-semibold"
          >
            {deleting ? "A apagar..." : "Sim, Apagar Modelo"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
