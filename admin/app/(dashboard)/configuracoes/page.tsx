"use client";

import * as React from "react";
import { getApiUrl } from "@/lib/api";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
} from "lucide-react";
import { toast } from "sonner";

export default function ConfiguracoesPage() {
  const [apiUrl, setApiUrl] = React.useState("");
  const [pingStatus, setPingStatus] = React.useState<"idle" | "testing" | "online" | "error">("idle");

  React.useEffect(() => {
    setApiUrl(getApiUrl());
  }, []);

  async function testApiConnection() {
    try {
      setPingStatus("testing");
      const url = getApiUrl();
      const res = await fetch(`${url}/admin/licencas?limit=1`);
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

  return (
    <div className="flex flex-1 flex-col gap-6 max-w-5xl">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Configurações e Infraestrutura
        </h2>
        <p className="text-sm text-muted-foreground">
          Parâmetros operacionais do backend VaiVarrer, chaves de encriptação e status da API.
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
                <Badge variant="outline" className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400">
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
              <span className="text-muted-foreground">URL Resolvida em Tempo de Execução:</span>
              <div className="mt-1 rounded-xl border bg-muted/40 p-2.5 font-mono text-xs text-foreground select-all">
                {apiUrl || "A resolver..."}
              </div>
            </div>

            <p className="text-muted-foreground text-[11px]">
              A resolução automática deteta IPs da rede local (porta 3001) e domínios de produção com zero hardcoding.
            </p>
          </CardContent>
          <CardFooter className="border-t py-3">
            <Button
              variant="outline"
              size="sm"
              onPress={testApiConnection}
              isDisabled={pingStatus === "testing"}
              className="gap-1.5 text-xs w-full sm:w-auto"
            >
              <RotateCwIcon className={`size-3.5 ${pingStatus === "testing" ? "animate-spin" : ""}`} />
              {pingStatus === "testing" ? "A testar conexão..." : "Testar Conexão"}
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
                <strong className="text-foreground">AES-256-GCM em Repouso:</strong>
                <p className="text-[11px] mt-0.5">
                  Os ficheiros .pt são encriptados com a chave derivada do JWT_SECRET antes de serem persistidos no volume Docker.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <CpuIcon className="size-4 text-primary shrink-0 mt-0.5" />
              <div>
                <strong className="text-foreground">Chave One-Time por Sessão:</strong>
                <p className="text-[11px] mt-0.5">
                  Cada inicialização do bot no PC do cliente recebe uma chave de sessão efêmera e o payload é desencriptado diretamente em RAM.
                </p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="border-t py-3 text-xs text-muted-foreground font-mono text-[11px]">
            Status: Blindagem Ativa
          </CardFooter>
        </Card>
      </div>

      {/* Architecture Deep Dive */}
      <Card className="bg-card">
        <CardHeader>
          <CardDescription>Fluxo de Execução</CardDescription>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <TerminalIcon className="size-4.5 text-primary" />
            Topologia do Sistema VaiVarrer
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border bg-muted/20 p-4 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-primary font-mono text-[11px]">
                  1
                </span>
                Validação de Licença
              </div>
              <p className="text-muted-foreground text-[11px]">
                O cliente Wails/Go envia a chave de licença e o HWID da máquina. O backend valida a data de expiração e o bloqueio de hardware.
              </p>
            </div>

            <div className="rounded-xl border bg-muted/20 p-4 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-primary font-mono text-[11px]">
                  2
                </span>
                Stream One-Time
              </div>
              <p className="text-muted-foreground text-[11px]">
                O backend re-encripta o modelo com uma chave de uso único e envia o payload por stream HTTPS com cabeçalhos de integridade SHA-256.
              </p>
            </div>

            <div className="rounded-xl border bg-muted/20 p-4 space-y-1.5">
              <div className="font-semibold text-foreground flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-primary font-mono text-[11px]">
                  3
                </span>
                Injeção em RAM
              </div>
              <p className="text-muted-foreground text-[11px]">
                O processo Python do bot carrega o modelo diretamente na memória RAM (Zero-Disk Footprint), impedindo a extração do ficheiro .pt do disco.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
