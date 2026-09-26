"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Loader2,
} from "lucide-react";
import {
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
  DownloadIcon,
} from "@/components/ui/icons";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, copyToClipboard } from "@/lib/utils";
import {
  API_URL,
  clienteAtualizarPerfil,
  clienteMe,
  getClientAccessToken,
  resolveImageUrl,
  type ClientePerfil,
} from "@/lib/api";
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
  const [formError, setFormError] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState("v1.0.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState<ReleaseInfo | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [isUpToDate, setIsUpToDate] = useState(false);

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
    setIsUpToDate(false);
    try {
      const token = getClientAccessToken();
      const info = await CheckForAppUpdate(API_URL, token, appVersion);
      if (info && info.version && info.version !== appVersion) {
        setUpdateAvailable(info);
      } else {
        setUpdateAvailable(null);
        setIsUpToDate(true);
      }
    } catch (err: any) {
      toast.error("Erro ao verificar atualizações: " + (err?.message || "Servidor inacessível."));
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleDownloadAndInstall() {
    if (!updateAvailable) return;
    setDownloadingUpdate(true);
    try {
      toast.loading("A descarregar atualização...", { id: "update-toast" });
      const token = getClientAccessToken();
      const destPath = await DownloadAppUpdate(API_URL, token, updateAvailable);
      if (destPath) {
        toast.success("Atualização concluída. A reiniciar aplicação...", { id: "update-toast" });
        await InstallAppUpdate(destPath);
      }
    } catch (err: any) {
      toast.error("Falha na atualização: " + (err.message || "Tenta novamente mais tarde."), {
        id: "update-toast",
      });
      setDownloadingUpdate(false);
    }
  }

  async function handleCopyKey() {
    if (!perfil?.chave) return;
    const ok = await copyToClipboard(perfil.chave);
    if (ok) {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }
  }

  async function handleSubmitProfile(e: FormEvent) {
    e.preventDefault();
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setFormError("O nome de utilizador é obrigatório.");
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const updated = await clienteAtualizarPerfil({
        nome_utilizador: cleanUsername,
        discord_id: discordId.trim() || null,
      });
      setPerfil((prev) => ({ ...(prev ?? updated), ...updated }));
      try {
        void Events.Emit("profile-updated");
      } catch (_) {}
      toast.success("Perfil atualizado com sucesso.");
    } catch (err: any) {
      toast.error(err.message || "Falha ao guardar alterações.");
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
          : (perfil?.chave_tipo ?? "Padrão");

  const isProfileUnchanged =
    username === (perfil?.nome_utilizador || "") &&
    discordId === (perfil?.discord_id || "");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-8">
      {/* Cabeçalho da Página */}
      <header className="flex flex-col gap-1 border-b border-border pb-5">
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Conta e Licença
        </h1>
        <p className="text-xs text-muted-foreground sm:text-sm">
          Informações da tua conta, licença ativa e definições de notificações.
        </p>
      </header>

      {/* SECÇÃO 1: Perfil de Utilizador */}
      <section aria-labelledby="section-profile" className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Avatar className="size-12 shrink-0 border border-border">
            {(perfil as any)?.avatar_url || (perfil as any)?.foto_url ? (
              <AvatarImage
                src={resolveImageUrl((perfil as any)?.avatar_url || (perfil as any)?.foto_url)}
                alt={perfil?.nome_utilizador || "Avatar"}
                className="object-cover"
              />
            ) : null}
            <AvatarFallback className="bg-muted text-xs font-semibold text-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col gap-0.5">
            <h2 id="section-profile" className="text-sm font-semibold text-foreground">
              {loading ? <Skeleton className="h-4 w-32" /> : (perfil?.nome_utilizador || "Utilizador")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {loading ? (
                <Skeleton className="h-3 w-24" />
              ) : perfil?.criado_em ? (
                `Membro desde ${new Date(perfil.criado_em).toLocaleDateString("pt-PT")}`
              ) : (
                "Conta local ativa"
              )}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmitProfile} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-username" className="text-xs font-medium text-foreground">
              Nome de utilizador
            </label>
            <Input
              id="profile-username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="O teu nome na aplicação"
              className={cn("text-xs h-9", formError && "border-destructive focus-visible:ring-destructive")}
              disabled={loading}
              aria-invalid={!!formError}
              aria-describedby={formError ? "username-error" : undefined}
            />
            {formError && (
              <p id="username-error" className="text-xs font-medium text-destructive">
                {formError}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-discord" className="text-xs font-medium text-foreground">
              ID do Discord
            </label>
            <Input
              id="profile-discord"
              value={discordId}
              onChange={(e) => setDiscordId(e.target.value)}
              placeholder="Ex: 345678901234567890"
              className="text-xs h-9 font-mono"
              disabled={loading}
              aria-describedby="discord-helper"
            />
            <p id="discord-helper" className="text-xs text-muted-foreground">
              Utilizado para receber capturas de ecrã e relatórios de conclusão por mensagem direta.
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              size="sm"
              disabled={saving || loading || isProfileUnchanged}
              className="h-8 text-xs font-medium px-4"
            >
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  A guardar...
                </>
              ) : (
                "Guardar alterações"
              )}
            </Button>
          </div>
        </form>
      </section>

      {/* SECÇÃO 2: Licença e Validade */}
      <section aria-labelledby="section-license" className="flex flex-col gap-3">
        <h2 id="section-license" className="text-sm font-semibold text-foreground">
          Licença e Faturação
        </h2>

        <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-border pb-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Plano subscrito</span>
              <span className="text-xs font-medium text-foreground">{planLabel}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">Data de expiração</span>
              <span className="text-xs font-medium text-foreground">
                {perfil?.expira_em
                  ? new Date(perfil.expira_em).toLocaleDateString("pt-PT")
                  : "Ilimitada (Acesso Vitalício)"}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="license-key-display" className="text-xs font-medium text-foreground">
              Chave de licença ativa
            </label>
            <div className="flex items-center gap-2">
              <div
                id="license-key-display"
                tabIndex={0}
                className="flex-1 rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground select-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {perfil?.chave
                  ? `${perfil.chave.slice(0, 10)}****************${perfil.chave.slice(-6)}`
                  : "Sem chave atribuída"}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 gap-1.5 text-xs shrink-0"
                onClick={handleCopyKey}
                disabled={!perfil?.chave}
              >
                {copiedKey ? (
                  <CheckIcon size={14} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <CopyIcon size={14} className="text-muted-foreground" />
                )}
                {copiedKey ? "Copiada" : "Copiar"}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* SECÇÃO 3: Aplicação e Atualizações */}
      <section aria-labelledby="section-system" className="flex flex-col gap-3">
        <h2 id="section-system" className="text-sm font-semibold text-foreground">
          Aplicação e Sistema
        </h2>

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium text-foreground">VaiVarrer Desktop</span>
              <span className="text-xs text-muted-foreground font-mono">Versão instalada: {appVersion}</span>
            </div>

            {updateAvailable ? (
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadAndInstall}
                disabled={downloadingUpdate}
                className="gap-1.5 text-xs h-8"
              >
                {downloadingUpdate ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <DownloadIcon size={14} />
                )}
                {downloadingUpdate ? "A atualizar..." : `Instalar ${updateAvailable.version}`}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCheckUpdate}
                disabled={checkingUpdate}
                className="gap-1.5 text-xs h-8"
              >
                <RefreshCwIcon size={14} loading={checkingUpdate} />
                {checkingUpdate ? "A verificar..." : "Verificar atualizações"}
              </Button>
            )}
          </div>

          {updateAvailable && (
            <p className="text-xs text-muted-foreground pt-1 border-t border-border">
              Nova versão{" "}
              <span className="font-semibold text-foreground">
                {updateAvailable.version}
              </span>{" "}
              disponível para instalação.
            </p>
          )}

          {!updateAvailable && isUpToDate && (
            <p className="text-xs text-emerald-500/90 dark:text-emerald-400 pt-1 border-t border-border">
              A aplicação está na versão mais recente.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
