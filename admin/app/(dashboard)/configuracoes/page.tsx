"use client";

import * as React from "react";
import { getApiUrl, setManualApiUrl } from "@/lib/api";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Settings2Icon,
  ServerIcon,
  ShieldCheckIcon,
  LockIcon,
  CpuIcon,
  CheckCircle2Icon,
  RadioIcon,
  RotateCwIcon,
  TerminalIcon,
  HardDriveIcon,
  SaveIcon,
  UndoIcon,
} from "lucide-react";
import { toast } from "sonner";

export default function ConfiguracoesPage() {
  const [apiUrl, setApiUrl] = React.useState("");
  const [customUrl, setCustomUrl] = React.useState("");
  const [isEditing, setIsEditing] = React.useState(false);
  const [pingStatus, setPingStatus] = React.useState<
    "idle" | "testing" | "online" | "error"
  >("idle");

  React.useEffect(() => {
    const current = getApiUrl();
    setApiUrl(current);
    setCustomUrl(current);
  }, []);

  async function testApiConnection(urlToTest?: string) {
    try {
      setPingStatus("testing");
      const url = (urlToTest || getApiUrl()).replace(/\/$/, "");
      const res = await fetch(`${url}/health`, { cache: "no-store" }).catch(async () => {
        return await fetch(`${url}/admin/licencas?limit=1`, { cache: "no-store" });
      });
      if (res.ok) {
        setPingStatus("online");
        toast.success("Conexão com a API estabelecida com sucesso!");
      } else {
        setPingStatus("error");
        toast.error(`A API respondeu com código ${res.status}`);
      }
    } catch (err: any) {
      setPingStatus("error");
      toast.error("Falha ao contactar o endpoint da API: " + err.message);
    }
  }

  function handleSaveCustomUrl() {
    if (!customUrl.trim()) {
      toast.error("Por favor insere um URL válido");
      return;
    }
    const clean = customUrl.trim().replace(/\/$/, "");
    setManualApiUrl(clean);
    setApiUrl(clean);
    setIsEditing(false);
    toast.success("URL da API atualizado!");
    testApiConnection(clean);
  }

  function handleResetDefaultUrl() {
    setManualApiUrl(null);
    const resolved = getApiUrl();
    setApiUrl(resolved);
    setCustomUrl(resolved);
    setIsEditing(false);
    toast.success("URL restaurado para o padrão do sistema");
    testApiConnection(resolved);
  }

  return (
    <div className="flex flex-1 flex-col gap-6 max-w-5xl">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Configurações e Infraestrutura
        </h2>
        <p className="text-sm text-muted-foreground">
          Parâmetros operacionais do backend VaiVarrer, chaves de encriptação e
          status da API.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Card 1: API Endpoint Connection */}
        <Card>
          <CardHeader>
            <CardDescription>Conexão com o Backend</CardDescription>
            <CardTitle className="flex items-center justify-between text-base font-semibold">
              <span className="flex items-center gap-2">
                <ServerIcon className="size-4.5 text-primary" />
                Endpoint da API
              </span>
              {pingStatus === "online" ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400"
                >
                  <CheckCircle2Icon className="size-3" /> Online
                </Badge>
              ) : pingStatus === "error" ? (
                <Badge variant="destructive" className="gap-1">
                  Desconectado
                </Badge>
              ) : (
                <Badge variant="secondary">Pronto</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground font-medium">
                  URL Ativo da API:
                </span>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="text-[11px] text-primary hover:underline"
                  >
                    Personalizar
                  </button>
                )}
              </div>

              {isEditing ? (
                <div className="mt-1.5 space-y-2">
                  <Input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://vaivarrer.jauzin23.com"
                    className="font-mono text-xs h-8"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onPress={handleSaveCustomUrl}
                    >
                      <SaveIcon className="size-3" /> Guardar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1"
                      onPress={handleResetDefaultUrl}
                    >
                      <UndoIcon className="size-3" /> Restaurar Padrão
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onPress={() => {
                        setCustomUrl(apiUrl);
                        setIsEditing(false);
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-1 rounded-xl border bg-muted/40 p-2.5 font-mono text-xs text-foreground select-all break-all">
                  {apiUrl || "A resolver..."}
                </div>
              )}
            </div>

            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Todas as requisições administrativas e ficheiros estáticos (incluindo logótipos de servidores)
              são resolvidos através deste endpoint.
            </p>
          </CardContent>
          <CardFooter className="border-t py-3">
            <Button
              variant="outline"
              size="sm"
              onPress={() => testApiConnection()}
              isDisabled={pingStatus === "testing"}
              className="gap-1.5 text-xs w-full sm:w-auto"
            >
              <RotateCwIcon
                className={`size-3.5 ${pingStatus === "testing" ? "animate-spin" : ""}`}
              />
              {pingStatus === "testing"
                ? "A testar conexão..."
                : "Testar Conexão"}
            </Button>
          </CardFooter>
        </Card>

        {/* Card 2: Security & Encryption Engine */}
        <Card>
          <CardHeader>
            <CardDescription>Criptografia de Modelos</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheckIcon className="size-4.5 text-emerald-500" />
              Engine de Segurança
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <LockIcon className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <strong className="text-foreground">
                  AES-256-GCM em Repouso:
                </strong>
                <p className="text-[11px] mt-0.5">
                  Os ficheiros .pt são encriptados com a chave derivada do
                  JWT_SECRET antes de serem persistidos no volume Docker.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <CpuIcon className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <strong className="text-foreground">
                  Chave One-Time por Sessão:
                </strong>
                <p className="text-[11px] mt-0.5">
                  Cada inicialização do bot no PC do cliente recebe uma chave de
                  sessão efêmera e o payload é desencriptado diretamente em RAM.
                </p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="border-t py-3 text-xs text-muted-foreground font-mono text-[11px]">
            Status: Blindagem Ativa
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
