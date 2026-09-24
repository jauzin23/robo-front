"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Loader2,
  Laptop,
  User,
  Calendar,
  Save,
  Download,
} from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  API_URL,
  clienteAtualizarPerfil,
  clienteMe,
  getClientAccessToken,
  resolveImageUrl,
  type ClientePerfil,
} from "@/lib/api";
import { copyToClipboard } from "@/lib/utils";
import { Events } from "@wailsio/runtime";
import {
  GetAppVersion,
  CheckForAppUpdate,
  DownloadAppUpdate,
  InstallAppUpdate,
} from "@/bindings/vaivarrer-desktop/backend/updater/service";
import type { ReleaseInfo } from "@/bindings/vaivarrer-desktop/backend/updater/models";

export default function ProfilePage() {
  const [copiedKey, setCopiedKey] = useState(false);
  const [perfil, setPerfil] = useState<ClientePerfil | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [username, setUsername] = useState("");
  const [discordId, setDiscordId] = useState("");
  const [appVersion, setAppVersion] = useState("v1.0.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] =
    useState<ReleaseInfo | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);

  useEffect(() => {
    void GetAppVersion()
      .then((ver) => setAppVersion(ver || "v1.0.0"))
      .catch(() => setAppVersion("v1.0.0"));

    void clienteMe()
      .then((me) => {
        setPerfil(me);
        setUsername(me.nome_utilizador || "");
        setDiscordId(me.discord_id || "");
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
        toast.error("Não foi possível carregar as informações do perfil.");
      });
  }, []);

  async function handleCheckUpdate() {
    setCheckingUpdate(true);
    try {
      const token = getClientAccessToken();
      const info = await CheckForAppUpdate(API_URL, token, appVersion);
      if (info && info.version && info.version !== appVersion) {
        setUpdateAvailable(info);
        toast.info(`Nova versão ${info.version} disponível!`, {
          description:
            info.name || "Podes descarregar e aplicar a atualização agora.",
        });
      } else {
        setUpdateAvailable(null);
        toast.success("Nenhuma atualização disponível", {
          description: `Já estás a utilizar a versão mais recente.`,
        });
      }
    } catch (err: any) {
      toast.error("Erro ao verificar atualizações", {
        description: err?.message || "Não foi possível contactar o servidor de atualizações.",
      });
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleDownloadAndInstall() {
    if (!updateAvailable) return;
    setDownloadingUpdate(true);
    try {
      toast.loading("A descarregar a atualização...", {
        id: "update-toast",
      });
      const token = getClientAccessToken();
      const destPath = await DownloadAppUpdate(API_URL, token, updateAvailable);
      if (destPath) {
        toast.success("Atualização pronta. A reiniciar aplicação...", {
          id: "update-toast",
        });
        await InstallAppUpdate(destPath);
      }
    } catch (err: any) {
      toast.error("Falha ao descarregar atualização", {
        id: "update-toast",
        description: err.message || "Tenta novamente mais tarde.",
      });
      setDownloadingUpdate(false);
    }
  }

  async function handleCopyKey() {
    if (!perfil?.chave) return;
    const ok = await copyToClipboard(perfil.chave);
    if (ok) {
      setCopiedKey(true);
      toast.success("Chave de licença copiada!");
      setTimeout(() => setCopiedKey(false), 2000);
    }
  }

  async function handleSaveProfile() {
    if (!username.trim()) {
      toast.error("O nome de utilizador não pode ficar vazio.");
      return;
    }
    setSaving(true);
    try {
      const updated = await clienteAtualizarPerfil({
        nome_utilizador: username.trim(),
        discord_id: discordId.trim() || null,
      });
      setPerfil((prev) => ({ ...(prev ?? updated), ...updated }));
      try {
        void Events.Emit("profile-updated");
      } catch (_) {}
      toast.success("Perfil atualizado com sucesso!");
    } catch (err: any) {
      toast.error(err.message || "Falha ao guardar alterações");
    } finally {
      setSaving(false);
    }
  }

  const initials =
    (perfil?.nome_utilizador || username || "VV")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "VV";

  const planLabel =
    perfil?.chave_tipo === "vitalicio"
      ? "Vitalício"
      : perfil?.chave_tipo === "um_mes"
        ? "1 Mês"
        : perfil?.chave_tipo === "uma_semana"
          ? "1 Semana"
          : (perfil?.chave_tipo ?? null);

  return (
    <div className="mx-auto flex w-full max-w-3xl xl:max-w-4xl flex-1 flex-col gap-6 px-6 sm:px-8 py-6">
      <div className="flex flex-col gap-1.5 pt-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          Conta e licença
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Dados e estado da tua licença.
        </p>
      </div>

      {/* Identity strip */}
      <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-5 shadow-xs">
        <Avatar className="size-12 border border-border ring-1 ring-border/50 shrink-0">
          {(perfil as any)?.avatar_url || (perfil as any)?.foto_url ? (
            <AvatarImage
              src={resolveImageUrl((perfil as any)?.avatar_url || (perfil as any)?.foto_url)}
              alt={perfil?.nome_utilizador || "Avatar"}
              className="object-cover"
            />
          ) : null}
          <AvatarFallback className="text-sm font-bold bg-primary/10 text-primary">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {loading ? (
              <Skeleton className="h-4 w-28" />
            ) : (
              <span className="text-sm font-semibold text-foreground truncate">
                {perfil?.nome_utilizador}
              </span>
            )}
            {planLabel && (
              <Badge
                variant="outline"
                className="font-mono text-[9px] uppercase px-1.5 border-primary/30 text-primary bg-primary/5 shrink-0 h-4 inline-flex items-center font-medium"
              >
                {planLabel}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
            <Calendar className="size-3 shrink-0" />
            {loading ? (
              <Skeleton className="h-3 w-20 inline-block" />
            ) : perfil?.criado_em ? (
              <span>
                Membro desde{" "}
                {new Date(perfil.criado_em).toLocaleDateString("pt-PT")}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Card: Perfil */}
      <Card className="rounded-xl border border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <User className="size-4 text-primary shrink-0" />
            <CardTitle className="text-sm font-semibold">
              Dados do Perfil
            </CardTitle>
          </div>
          <CardDescription className="text-xs">
            Nome visível na aplicação.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="profile-username"
              className="text-xs font-medium text-foreground"
            >
              Nome de Utilizador
            </label>
            <Input
              id="profile-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="O teu nome ou tag..."
              className="text-xs h-9"
              disabled={loading}
            />
          </div>

          <div className="flex flex-col gap-1.5 mt-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="profile-discord"
                className="text-xs font-medium text-foreground"
              >
                Discord ID (para Notificações)
              </label>
              {perfil?.discord_id ? (
                <Badge
                  variant="outline"
                  className="text-[9px] text-emerald-500 border-emerald-500/30 bg-emerald-500/10 font-mono px-1.5 py-0"
                >
                  Configurado
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="text-[9px] text-amber-500 border-amber-500/30 bg-amber-500/10 font-mono px-1.5 py-0"
                >
                  Não configurado
                </Badge>
              )}
            </div>
            <Input
              id="profile-discord"
              value={discordId}
              onChange={(e) => setDiscordId(e.target.value)}
              placeholder="Ex: 345678901234567890"
              className="text-xs h-9 font-mono"
              disabled={loading}
            />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              ID numérico da tua conta Discord. Necessário para receberes prints e resumos de conclusão por DM.
            </p>
          </div>
        </CardContent>
        <CardFooter className="border-t border-border p-4 sm:p-5 flex justify-end bg-muted/10">
          <Button
            size="sm"
            onClick={handleSaveProfile}
            disabled={
              saving ||
              loading ||
              (username === (perfil?.nome_utilizador || "") &&
                discordId === (perfil?.discord_id || ""))
            }
            className="gap-1.5 text-xs font-semibold h-8"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            {saving ? "A guardar..." : "Guardar Alterações"}
          </Button>
        </CardFooter>
      </Card>

      {/* Card: Licença */}
      <Card className="rounded-xl border border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary shrink-0" />
            <CardTitle className="text-sm font-semibold">
              Chave de Licença
            </CardTitle>
          </div>
          <CardDescription className="text-xs">
            Chave criptográfica vinculada a este computador.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-lg border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground truncate select-all">
              {perfil?.chave
                ? `${perfil.chave.slice(0, 12)}........${perfil.chave.slice(-6)}`
                : "Sem chave atribuída"}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 gap-1.5 text-xs shrink-0"
              onClick={handleCopyKey}
              disabled={!perfil?.chave}
            >
              {copiedKey ? (
                <Check className="size-3.5 text-emerald-500" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copiedKey ? "Copiada" : "Copiar"}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border bg-muted/20 p-3 flex flex-col gap-0.5">
              <span className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
                Plano
              </span>
              <span className="text-xs font-semibold text-foreground">
                {planLabel ?? "Indisponível"}
              </span>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3 flex flex-col gap-0.5">
              <span className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
                Validade
              </span>
              <span className="text-xs font-semibold text-foreground">
                {perfil?.expira_em
                  ? new Date(perfil.expira_em).toLocaleDateString("pt-PT")
                  : "Ilimitada (Vitalício)"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Card: Aplicação */}
      <Card className="rounded-xl border border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Laptop className="size-4 text-primary shrink-0" />
            <CardTitle className="text-sm font-semibold">Aplicação</CardTitle>
          </div>
          <CardDescription className="text-xs">
            Versão instalada e verificação de atualizações.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex flex-col gap-0.5">
                <p className="text-xs font-semibold text-foreground">
                  VaiVarrer Desktop
                </p>
                <p className="text-[11px] text-muted-foreground font-mono">
                  {appVersion}
                </p>
              </div>
            </div>
            {updateAvailable ? (
              <Button
                size="sm"
                onClick={handleDownloadAndInstall}
                disabled={downloadingUpdate}
                className="gap-1.5 text-xs h-8"
              >
                {downloadingUpdate ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                {downloadingUpdate
                  ? "A atualizar..."
                  : `Atualizar para ${updateAvailable.version}`}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleCheckUpdate}
                disabled={checkingUpdate}
                className="gap-1.5 text-xs h-8"
              >
                <RefreshCw
                  className={cn("size-3.5", checkingUpdate && "animate-spin")}
                />
                {checkingUpdate ? "A verificar..." : "Verificar"}
              </Button>
            )}
          </div>
          {updateAvailable && (
            <p className="text-xs text-muted-foreground mt-3">
              Nova versão{" "}
              <span className="font-semibold text-foreground">
                {updateAvailable.version}
              </span>{" "}
              disponível para instalação.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
